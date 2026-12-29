-- =====================================================================
-- LitroGo · Programar la importación de precios cada 30 minutos
-- Es el ÚLTIMO paso: ejecútalo después de todas las migraciones y de
-- desplegar la Edge Function "importar-precios" con su CRON_SECRET. No es
-- una migración: lleva datos de TU proyecto. No guardes en GitHub el
-- archivo ya rellenado.
--
-- Cambia las dos líneas marcadas con "<<<" y ejecuta el archivo ENTERO.
-- Lo hace en este orden, y si algo falla se para ahí:
--   1. Revisa los dos valores. Si están mal, no cambia nada.
--   2. Activa pg_net y pg_cron si no lo están.
--   3. Llama a la función con el secreto para comprobar que es el mismo que
--      CRON_SECRET (esa llamada no importa precios). Si no lo es, se queda
--      la programación que hubiera, con sus datos anteriores.
--   4. Guarda los valores cifrados en Vault, quita programaciones repetidas,
--      deja una sola y comprueba que todo ha quedado como debe.
-- Se puede repetir para cambiar los datos: nunca quedan dos.
--
-- La función se ejecuta siempre en Fráncfort (cabecera x-region): el Ministerio
-- solo admite conexiones desde la Unión Europea. Si esa región tuviera una avería,
-- cambia eu-central-1 por eu-west-1 (Irlanda) o eu-west-3 (París). Londres y Zúrich NO valen.
--
-- Qué necesita: el rol "postgres", que es el del SQL Editor, y las
-- extensiones pg_cron (la programación), pg_net (la llamada) y
-- supabase_vault (los secretos; Supabase la trae ya activada).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1 y 2. Revisar los valores, activar las extensiones y preguntar a la función
-- ---------------------------------------------------------------------
begin;
do $$
declare
  v_url      text := 'https://TU-PROYECTO.supabase.co';   -- <<< tu Project URL
  v_secreto  text := 'CAMBIA-ESTE-SECRETO';               -- <<< lo mismo que pusiste en CRON_SECRET (32 caracteres o más)
  v_peticion bigint;
begin
  v_url := rtrim(btrim(v_url), '/');
  if v_url !~ '^https://[a-z0-9-]+\.supabase\.co$' then
    raise exception 'Cambia la dirección del proyecto (https://TU-PROYECTO.supabase.co) por la tuya. Has puesto: %. No se ha cambiado nada.', v_url;
  end if;
  if v_secreto = 'CAMBIA-ESTE-SECRETO' or char_length(v_secreto) < 32 or v_secreto ~ '[^!-~]' then
    raise exception 'Cambia el secreto: tiene que ser el mismo que CRON_SECRET, tener al menos 32 caracteres y no llevar espacios, acentos ni saltos de línea. No se ha cambiado nada.';
  end if;
  if to_regclass('vault.secrets') is null then
    raise exception 'Falta la extensión supabase_vault: actívala en Database → Extensions. No se ha cambiado nada.';
  end if;

  execute 'create extension if not exists pg_net';
  execute 'create extension if not exists pg_cron';

  execute $q$ select net.http_post(url := $1, headers := $2, body := '{"comprobar": true}'::jsonb, timeout_milliseconds := 20000) $q$
    into v_peticion
    using v_url || '/functions/v1/importar-precios', jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-central-1', 'x-litrogo-cron', v_secreto);

  -- solo la ve esta conexión, y los valores se borran en cuanto se han usado
  drop table if exists pg_temp.litrogo_programar;
  create temp table litrogo_programar as select v_peticion as peticion, v_url as url, v_secreto as secreto, null::text as problema;
end;
$$;
commit;   -- pg_net no manda la petición hasta que se confirma

-- ---------------------------------------------------------------------
-- 3. Esperar la respuesta (como mucho, medio minuto)
-- ---------------------------------------------------------------------
begin;
do $$
declare
  v_id       bigint := (select peticion from litrogo_programar);
  v_r        record;
  v_problema text := 'La función no ha contestado en 30 segundos. ¿Está desplegada "importar-precios"?';
begin
  for i in 1..60 loop
    select status_code, coalesce(content, '') as content, timed_out, error_msg into v_r from net._http_response where id = v_id;
    if found then
      v_problema := case
        when v_r.status_code = 200 and v_r.content like '%"comprobacion":"litrogo"%' then null
        when v_r.status_code = 401 and v_r.content like '%no autorizado%' then 'El secreto NO es el mismo que CRON_SECRET (o CRON_SECRET no está puesto). Míralo en Edge Functions → Secrets.'
        when v_r.status_code = 401 then 'Supabase ha rechazado la llamada antes de llegar a la función: desactiva "Verify JWT" en importar-precios.'
        when v_r.status_code = 404 then 'No existe la función "importar-precios" en ese proyecto: despliégala antes.'
        when v_r.status_code is null then 'No se ha podido llamar a la función: ' || coalesce(v_r.error_msg, 'sin respuesta')
        when v_r.status_code = 500 then 'La función funciona, pero no puede usar la base: ¿están aplicadas todas las migraciones? ' || left(v_r.content, 200)
        else 'Respuesta inesperada de la función (¿es una versión anterior?): ' || v_r.status_code || ' ' || left(v_r.content, 200) end;
      exit;
    end if;
    perform pg_sleep(0.5);
  end loop;
  update litrogo_programar set problema = v_problema, secreto = case when v_problema is null then secreto end;
end;
$$;
commit;

-- ---------------------------------------------------------------------
-- 4. Guardar, programar y comprobar. O todo o nada.
-- ---------------------------------------------------------------------
begin;
do $$
declare
  v_p    record;
  v_dato record;
  v_id   uuid;
  v_job  record;
  v_n    integer;
begin
  select * into v_p from litrogo_programar;
  if v_p.problema is not null then
    raise exception '% No se ha programado ni cambiado nada.', v_p.problema;
  end if;

  for v_dato in select * from (values ('litrogo_url', v_p.url, 'URL del proyecto LitroGo'), ('litrogo_cron', v_p.secreto, 'Secreto para llamar a importar-precios')) d (nombre, valor, para) loop
    select s.id into v_id from vault.secrets s where s.name = v_dato.nombre;
    if found then perform vault.update_secret(v_id, v_dato.valor, v_dato.nombre, v_dato.para);
    else perform vault.create_secret(v_dato.valor, v_dato.nombre, v_dato.para); end if;
  end loop;

  -- cualquier otra programación que llame a la misma función (otro nombre, u otro usuario) sobra
  for v_job in select jobid from cron.job where command like '%/functions/v1/importar-precios%' and (jobname is distinct from 'litrogo-importar-precios' or username <> current_user) loop
    perform cron.unschedule(v_job.jobid);
  end loop;
  -- con el mismo nombre, sustituye a la anterior
  perform cron.schedule('litrogo-importar-precios', '*/30 * * * *', $q$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_url') || '/functions/v1/importar-precios',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-region', 'eu-central-1',
                 'x-litrogo-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_cron')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $q$);
  perform cron.alter_job(job_id := jobid, active := true) from cron.job where jobname = 'litrogo-importar-precios' and not active;   -- por si estaba en pausa

  -- lo que ha quedado es lo que tenía que quedar
  select count(*) into v_n from vault.decrypted_secrets
   where (name = 'litrogo_url' and decrypted_secret = v_p.url) or (name = 'litrogo_cron' and decrypted_secret = v_p.secreto);
  if v_n <> 2 then raise exception 'Vault no ha guardado bien los valores. No se ha cambiado nada.'; end if;
  select count(*) into v_n from cron.job where command like '%/functions/v1/importar-precios%';
  if v_n <> 1 or not exists (select 1 from cron.job where jobname = 'litrogo-importar-precios' and schedule = '*/30 * * * *' and active) then
    raise exception 'Tendría que haber una sola programación activa y hay %. No se ha cambiado nada.', v_n;
  end if;
  drop table litrogo_programar;
end;
$$;
commit;

select 'Programada: cada 30 minutos. El secreto coincide con CRON_SECRET y Vault lo tiene bien guardado.' as resultado;

-- Para lanzarla una vez a mano (por ejemplo, justo después de programarla):
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_url') || '/functions/v1/importar-precios',
--     headers := jsonb_build_object('Content-Type','application/json','x-region','eu-central-1','x-litrogo-cron',
--                (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_cron')),
--     body := '{}'::jsonb, timeout_milliseconds := 150000);
-- Para ver el resultado: select * from net._http_response order by id desc limit 5;
-- Para ver si se ejecuta: select * from cron.job_run_details order by start_time desc limit 5;
-- Para pararla: select cron.unschedule('litrogo-importar-precios');
