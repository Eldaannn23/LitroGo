-- =====================================================================
-- LitroGo · Programar la importación de precios cada 30 minutos
-- Es el ÚLTIMO paso: ejecútalo después de todas las migraciones y de
-- desplegar la Edge Function "importar-precios". No es una migración: lleva
-- datos de TU proyecto. No guardes en GitHub el archivo ya rellenado.
--
-- Antes de ejecutarlo, cambia las dos líneas marcadas con "<<<". Si se te
-- olvida, da un error y no hace nada. Se puede repetir para cambiar los
-- datos. Los dos valores se guardan cifrados en Supabase Vault.
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

begin;
do $$
declare
  v_url     text := 'https://TU-PROYECTO.supabase.co';   -- <<< tu Project URL
  v_secreto text := 'CAMBIA-ESTE-SECRETO';               -- <<< lo mismo que pusiste en CRON_SECRET (32 caracteres o más)
  v_dato    record;
  v_id      uuid;
begin
  v_url := rtrim(btrim(v_url), '/');
  if v_url !~ '^https://[a-z0-9-]+\.supabase\.co$' then
    raise exception 'Cambia la dirección del proyecto (https://TU-PROYECTO.supabase.co) por la tuya. Has puesto: %', v_url;
  end if;
  if v_secreto = 'CAMBIA-ESTE-SECRETO' or char_length(v_secreto) < 32 then
    raise exception 'Cambia el secreto: tiene que ser el mismo que CRON_SECRET y tener al menos 32 caracteres';
  end if;
  for v_dato in select * from (values ('litrogo_url', v_url, 'URL del proyecto LitroGo'), ('litrogo_cron', v_secreto, 'Secreto para llamar a importar-precios')) d (nombre, valor, para) loop
    select s.id into v_id from vault.secrets s where s.name = v_dato.nombre;
    if found then perform vault.update_secret(v_id, v_dato.valor, v_dato.nombre, v_dato.para);
    else perform vault.create_secret(v_dato.valor, v_dato.nombre, v_dato.para); end if;
  end loop;
end;
$$;

-- con el mismo nombre, sustituye a la programación anterior
select cron.schedule(
  'litrogo-importar-precios',
  '*/30 * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_url') || '/functions/v1/importar-precios',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-litrogo-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_cron')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
commit;

-- Para lanzarla una vez a mano (por ejemplo, justo después de crearla):
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_url') || '/functions/v1/importar-precios',
--     headers := jsonb_build_object('Content-Type','application/json','x-litrogo-cron',
--                (select decrypted_secret from vault.decrypted_secrets where name = 'litrogo_cron')),
--     body := '{}'::jsonb, timeout_milliseconds := 120000);
-- Para ver el resultado: select * from net._http_response order by id desc limit 5;
-- Para ver si se ejecuta: select * from cron.job_run_details order by start_time desc limit 5;
-- Para pararla: select cron.unschedule('litrogo-importar-precios');
