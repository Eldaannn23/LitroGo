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
--   2. Activa pg_net si no lo está: sin ella no se puede preguntar a la función.
--   3. Llama a la función con el secreto para comprobar que es el mismo que
--      CRON_SECRET (esa llamada no importa precios).
--   4. Activa pg_cron si no lo está, guarda los valores cifrados en Vault, quita
--      programaciones repetidas, deja una sola y comprueba que todo ha quedado
--      como debe. O todo o nada.
-- Se puede repetir para cambiar los datos: nunca quedan dos.
--
-- Qué queda cambiado si falla:
--   · en el paso 1: nada.
--   · en el 3 o en el 4 (secreto distinto, función que no existe, que da error o
--     que no contesta, Vault...): lo único que puede quedar es la extensión pg_net
--     activada, y el mensaje lo dice. Por sí sola no hace nada. La programación que
--     hubiera, su dirección y su secreto siguen exactamente como estaban.
--
-- Cómo ha ido: lo dice la tabla de resultados, que empieza por "Programada" o por
-- "NO PROGRAMADA" con el motivo. Es a propósito que un fallo no salga como error de
-- PostgreSQL: con un error, apuntaría en sus registros la consulta entera, con el secreto.
-- (Si lo lanzas con psql, mira ese texto: el código de salida será 0.)
--
-- El secreto: mientras se espera la respuesta está solo en la memoria de esta
-- conexión, y al terminar se borra, vaya bien o mal. pg_net lo guarda en su cola hasta
-- que envía la petición, y Vault, cifrado. No sale en ninguna otra tabla, ni en el
-- resultado, ni en los registros, ni en las estadísticas de consultas. Quedan dos
-- casos que este archivo no puede evitar:
--   · El SQL Editor guarda las consultas: borra esta cuando termines.
--   · Si al rellenarlo se rompe el SQL (por ejemplo, borrando una comilla) o cortas la
--     ejecución, PostgreSQL sí apunta la consulta en sus registros (Logs → Postgres; solo
--     los ve quien administra el proyecto). Si te pasa, cambia el secreto.
--
-- La función se ejecuta siempre en Fráncfort (cabecera x-region): el Ministerio
-- solo admite conexiones desde la Unión Europea. Si esa región tuviera una avería,
-- cambia eu-central-1 por eu-west-1 (Irlanda) o eu-west-3 (París). Londres y Zúrich NO valen.
--
-- Qué necesita: el rol "postgres", que es el del SQL Editor, y las
-- extensiones pg_cron (la programación), pg_net (la llamada) y
-- supabase_vault (los secretos; Supabase la trae ya activada).
-- =====================================================================

-- Tus dos valores. Van en un "select" aparte porque así PostgreSQL no los guarda en las estadísticas de consultas
-- (pg_stat_statements cambia los valores de un "select" por $1, pero de un bloque "do" guarda el texto entero).
select set_config('litrogo.programar', jsonb_build_object(
  'url',     'https://TU-PROYECTO.supabase.co',   -- <<< tu Project URL
  'secreto', 'CAMBIA-ESTE-SECRETO'                -- <<< lo mismo que pusiste en CRON_SECRET (32 caracteres o más)
)::text, false) is not null as valores_leidos;

-- ---------------------------------------------------------------------
-- 1 y 2. Revisar los valores, activar pg_net y preguntar a la función
-- ---------------------------------------------------------------------
begin;
do $$
declare
  v_p        jsonb := coalesce(nullif(current_setting('litrogo.programar', true), ''), '{}')::jsonb;
  v_url      text := rtrim(btrim(v_p->>'url'), '/');
  v_secreto  text := v_p->>'secreto';
  v_nueva    boolean := not exists (select 1 from pg_extension where extname = 'pg_net');
  v_peticion bigint;
  v_problema text;
begin
  if v_url is null or v_secreto is null then
    v_problema := 'Ejecuta el archivo entero, desde el principio. No se ha cambiado nada.';
  elsif v_url !~ '^https://[a-z0-9-]+\.supabase\.co$' then   -- sin repetir lo que se ha puesto: podría ser el secreto
    v_problema := 'Cambia la dirección del proyecto (https://TU-PROYECTO.supabase.co) por la tuya: tiene que tener esa misma forma. No se ha cambiado nada.';
  elsif v_secreto = 'CAMBIA-ESTE-SECRETO' or char_length(v_secreto) < 32 or v_secreto ~ '[^!-~]' then
    v_problema := 'Cambia el secreto: tiene que ser el mismo que CRON_SECRET, tener al menos 32 caracteres y no llevar espacios, acentos ni saltos de línea. No se ha cambiado nada.';
  elsif to_regclass('vault.secrets') is null then
    v_problema := 'Falta la extensión supabase_vault: actívala en Database → Extensions. No se ha cambiado nada.';
  else
    begin
      execute 'create extension if not exists pg_net';
      execute $q$ select net.http_post(url := $1, headers := $2, body := '{"comprobar": true}'::jsonb, timeout_milliseconds := 20000) $q$
        into v_peticion
        using v_url || '/functions/v1/importar-precios', jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-central-1', 'x-litrogo-cron', v_secreto);
    exception   -- lo hecho desde este "begin" se ha deshecho: también pg_net, si la acababa de activar
      when query_canceled then v_problema := 'Se ha cancelado antes de terminar. No se ha cambiado nada.';
      when others then v_problema := 'No se ha podido llamar a la función con pg_net: ' || replace(sqlerrm, v_secreto, '(secreto)') || '. No se ha cambiado nada.';
    end;
  end if;

  -- para el paso siguiente: en la memoria de esta conexión, sin pasar por ninguna tabla. Si hay un problema, ya sin el secreto
  perform set_config('litrogo.programar', (case when v_problema is not null then jsonb_build_object('problema', v_problema)
    else jsonb_build_object('peticion', v_peticion, 'url', v_url, 'secreto', v_secreto, 'pg_net_nueva', v_nueva) end)::text, false);
end;
$$;
commit;   -- pg_net no manda la petición hasta que se confirma

-- ---------------------------------------------------------------------
-- 3 y 4. Esperar la respuesta (como mucho, medio minuto) y, si es buena, guardar, programar y comprobar.
--   Tampoco aquí se da ningún error: se apunta el problema y se confirma, para que el secreto se borre de verdad
--   (un error desharía también ese borrado) y no acabe en los registros.
-- ---------------------------------------------------------------------
begin;
do $$
declare
  v_p        jsonb := nullif(current_setting('litrogo.programar', true), '')::jsonb;
  v_r        record;
  v_dato     record;
  v_id       uuid;
  v_job      record;
  v_n        integer;
  v_problema text;
begin
  if v_p->>'secreto' is null then   -- los valores estaban mal, o falta la primera parte
    perform set_config('litrogo.programar', jsonb_build_object('hecho', true, 'problema',
      coalesce(case when v_p->>'hecho' is null then v_p->>'problema' end, 'Ejecuta el archivo entero, desde el principio. No se ha cambiado nada.'))::text, false);
    return;
  end if;
  begin
    v_problema := 'La función no ha contestado en 30 segundos. ¿Está desplegada "importar-precios"?';
    for i in 1..60 loop
      select status_code, coalesce(content, '') as content, timed_out, error_msg into v_r from net._http_response where id = (v_p->>'peticion')::bigint;
      if found then
        v_problema := case
          when v_r.status_code = 200 and v_r.content like '%"comprobacion":"litrogo"%' then null
          when v_r.status_code = 401 and v_r.content like '%no autorizado%' then 'El secreto NO es el mismo que CRON_SECRET (o CRON_SECRET no está puesto). Míralo en Edge Functions → Secrets.'
          when v_r.status_code = 401 then 'Supabase ha rechazado la llamada antes de llegar a la función: desactiva "Verify JWT" en importar-precios.'
          when v_r.status_code = 404 then 'No existe la función "importar-precios" en ese proyecto: despliégala antes.'
          when v_r.status_code is null and (v_r.timed_out or v_r.error_msg ilike '%timeout%') then 'La función no ha contestado en 20 segundos. Mira sus registros en Edge Functions → importar-precios → Logs.'
          when v_r.status_code is null then 'No se ha podido llamar a la función: ' || coalesce(v_r.error_msg, 'sin respuesta')
          when v_r.status_code >= 500 and v_r.content like '%"comprobacion":"litrogo"%' then 'El secreto es correcto, pero la función no puede usar la base: ¿están aplicadas todas las migraciones? ' || left(v_r.content, 200)
          when v_r.status_code >= 500 then 'La función ha fallado (' || v_r.status_code || '). Mira sus registros en Edge Functions → importar-precios → Logs. ' || left(v_r.content, 200)
          else 'Respuesta inesperada de la función (¿es una versión anterior?): ' || v_r.status_code || ' ' || left(v_r.content, 200) end;
        exit;
      end if;
      perform pg_sleep(0.5);
    end loop;

    if v_problema is null then
      execute 'create extension if not exists pg_cron';

      for v_dato in select * from (values ('litrogo_url', v_p->>'url', 'URL del proyecto LitroGo'), ('litrogo_cron', v_p->>'secreto', 'Secreto para llamar a importar-precios')) d (nombre, valor, para) loop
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
       where (name = 'litrogo_url' and decrypted_secret = v_p->>'url') or (name = 'litrogo_cron' and decrypted_secret = v_p->>'secreto');
      if v_n <> 2 then raise exception 'Vault no ha guardado bien los valores.'; end if;
      select count(*) into v_n from cron.job where command like '%/functions/v1/importar-precios%';
      if v_n <> 1 or not exists (select 1 from cron.job where jobname = 'litrogo-importar-precios' and schedule = '*/30 * * * *' and active) then
        raise exception 'Tendría que haber una sola programación activa y hay %.', v_n;
      end if;
    end if;
  exception
    -- lo hecho desde el "begin" de arriba se ha deshecho: también pg_cron, si la acababa de activar
    when query_canceled then v_problema := 'Se ha cancelado antes de terminar.';
    when others then v_problema := 'No se ha podido programar: ' || sqlerrm;
  end;

  if v_problema is not null then   -- si la petición sigue en la cola, que no salga más tarde ni se quede ahí con el secreto
    begin delete from net.http_request_queue where id = (v_p->>'peticion')::bigint; exception when others then null; end;
    v_problema := replace(v_problema, v_p->>'secreto', '(secreto)') || ' No se ha programado nada: si ya había una programación, sigue igual.'
      || case when (v_p->>'pg_net_nueva')::boolean then ' La extensión pg_net se ha quedado activada; por sí sola no hace nada.' else '' end;
  end if;
  perform set_config('litrogo.programar', jsonb_build_object('hecho', true, 'problema', v_problema)::text, false);
end;
$$;
commit;

-- ---------------------------------------------------------------------
-- Decir cómo ha ido
-- ---------------------------------------------------------------------
select case
         when p->>'hecho' is null then 'NO PROGRAMADA. No ha llegado al final: ejecuta el archivo entero.'
         when p->>'problema' is not null then 'NO PROGRAMADA. ' || (p->>'problema')
         else 'Programada: cada 30 minutos. El secreto coincide con CRON_SECRET y Vault lo tiene bien guardado.'
       end as resultado
  from (select nullif(current_setting('litrogo.programar', true), '')::jsonb) x (p);

-- Para lanzarla una vez a mano (por ejemplo, justo después de programarla):
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_url') || '/functions/v1/importar-precios',
--     headers := jsonb_build_object('Content-Type','application/json','x-region','eu-central-1','x-litrogo-cron',
--                (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_cron')),
--     body := '{}'::jsonb, timeout_milliseconds := 150000);
-- Para ver el resultado: select * from net._http_response order by id desc limit 5;
-- Para ver si se ejecuta: select * from cron.job_run_details order by start_time desc limit 5;
-- Para pararla: select cron.unschedule('litrogo-importar-precios');
