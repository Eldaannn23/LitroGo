// supabase/programar_importacion.sql con pg_cron, pg_net y Vault IMITADOS, con lo justo. Con los de verdad: pruebas/extensiones/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crearBase } from "./ayuda/base.mjs";

const guion = readFileSync(new URL("../supabase/programar_importacion.sql", import.meta.url), "utf8");
const A = "a".repeat(40), C = "c".repeat(40), URL_A = "https://abc.supabase.co";
const EXTENSIONES = `create schema vault; create schema cron; create schema net;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text, description text);
  create view vault.decrypted_secrets as select name, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(a text, b text, c text) returns uuid language sql as $$ insert into vault.secrets (secret, name, description) values (a, b, c) returning id $$;
  create function vault.update_secret(i uuid, a text, b text, c text) returns void language sql as $$ update vault.secrets set secret = a, name = b, description = c where id = i $$;
  create table cron.job (jobid bigint generated always as identity, jobname text, schedule text, command text, active boolean default true, username text default current_user, unique (jobname, username));
  create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (a, b, c) on conflict (jobname, username) do update set schedule = b, command = c returning jobid $$;
  create function cron.unschedule(i bigint) returns boolean language sql as $$ delete from cron.job where jobid = i returning true $$;
  create function cron.alter_job(job_id bigint, active boolean) returns void language sql as $$ update cron.job set active = $2 where jobid = $1 $$;
  create table net._http_response (id bigint generated always as identity, status_code int, content text, timed_out boolean, error_msg text);
  create table public.funcion (secreto text, modo text, llamadas int default 0); insert into public.funcion values ('${A}', 'bien');
  create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language plpgsql as $$
  declare f public.funcion; r bigint; si boolean; begin
    if body <> '{"comprobar": true}' then raise exception 'eso importaría precios'; end if;
    if headers->>'x-region' is distinct from 'eu-central-1' then raise exception 'sin región: el Ministerio solo admite conexiones de la UE'; end if;
    update public.funcion set llamadas = llamadas + 1 returning * into f; si := headers->>'x-litrogo-cron' = f.secreto;
    insert into net._http_response (status_code, content, error_msg) select x.a, x.b, x.c from (values
      ('bien', case when si then 200 else 401 end, case when si then '{"comprobacion":"litrogo","base":true}' else '{"error":"no autorizado"}' end, null),
      ('jwt', 401, '{"message":"Invalid JWT"}', null), ('no', 404, 'Not found', null), ('vieja', 200, '{"ok":true}', null), ('base', 500, '{"base":false}', null), ('red', null, null, 'no se resuelve el nombre')) x (m, a, b, c)
     where x.m = f.modo returning id into r;
    return r; end $$;`;
async function crear() {
  const x = await crearBase(), sql = guion.replace(/execute 'create extension .*;/g, ""); await x.pg.exec(EXTENSIONES);
  x.uno = async (q) => (await x.admin(q)).rows[0];
  x.correr = async (url, s) => {
    const listo = url ? sql.replace(/https:\/\/TU-PROYECTO\.supabase\.co(?=';)/, url).replace(/'CAMBIA-ESTE-SECRETO'(?=;)/, `'${s}'`) : sql;
    try { return await x.pg.exec(listo); } catch (e) { await x.pg.exec("rollback").catch(() => {}); throw e; }
  };
  x.foto = async () => JSON.stringify([(await x.admin("select name, secret from vault.secrets order by 1")).rows, (await x.admin("select jobid::int, jobname, schedule, active, command from cron.job order by 1")).rows]);
  return x;
}

test("con valores mal puestos no se toca nada: ni las extensiones, ni la función", async () => {
  assert.equal(guion.match(/^\s*create extension/gim), null, "ninguna extensión fuera del bloque que revisa los valores");
  for (const e of ["pg_net", "pg_cron"]) assert.ok(guion.indexOf(`'create extension if not exists ${e}'`) > guion.indexOf("Falta la extensión supabase_vault"), e + " se activa después de revisar");
  const x = await crear(), antes = await x.foto(); await assert.rejects(x.correr(), /TU-PROYECTO/);
  for (const [u, s, m] of [["http://abc.supabase.co", A, /dirección/], ["https://abc.supabase.co.malo.com", A, /dirección/], ["https://abc.supabase.co/functions", A, /dirección/], [URL_A, "corto", /secreto/], [URL_A, "CAMBIA-ESTE-SECRETO", /secreto/], [URL_A, "a".repeat(20) + " " + "a".repeat(20), /secreto/], [URL_A, "ñ".repeat(40), /secreto/]]) await assert.rejects(x.correr(u, s), m, u + " " + s);
  assert.equal(await x.foto(), antes); assert.equal((await x.uno("select llamadas n from funcion")).n, 0);
});
test("si el secreto no es el de la función, o la función no responde bien, no se programa y se dice por qué", async () => {
  const x = await crear(), antes = await x.foto(); await assert.rejects(x.correr(URL_A, C), /NO es el mismo que CRON_SECRET/);
  assert.equal((await x.uno("select secreto s from litrogo_programar")).s, null, "el secreto rechazado no se queda en la conexión");
  for (const [modo, m] of [["jwt", /Verify JWT/], ["no", /No existe la función/], ["vieja", /versión anterior/], ["base", /migraciones/], ["red", /no se resuelve/]]) { await x.admin("update funcion set modo = $1", [modo]); await assert.rejects(x.correr(URL_A, A), m, modo); }
  assert.equal(await x.foto(), antes);
});
test("primera instalación y segunda ejecución: cambia los datos, no duplica, quita las repetidas y reactiva", async () => {
  const x = await crear(), r = await x.correr(URL_A, A); assert.match(r.at(-1).rows[0].resultado, /Programada/);
  assert.match((await x.uno("select command c from cron.job")).c, /'x-region', 'eu-central-1'/, "también la programada");
  const una = await x.foto(); await x.correr(URL_A + "/", A); assert.equal(await x.foto(), una, "repetir lo mismo no cambia nada");
  for (const [n, c] of [["vieja", "select 1 -- https://abc.supabase.co/functions/v1/importar-precios"], [null, "select 2 -- /functions/v1/importar-precios"], ["ajena", "vacuum"]]) await x.admin("insert into cron.job (jobname, schedule, command) values ($1, '0 * * * *', $2)", [n, c]);
  await x.admin("update cron.job set active = false where jobname like 'litrogo%'"); await x.admin("update funcion set secreto = $1", [C]);
  await assert.rejects(x.correr(URL_A, A), /NO es el mismo/); assert.match(await x.foto(), new RegExp(A), "con el secreto equivocado se conserva lo que había");
  await x.correr("https://xyz.supabase.co", C);
  assert.deepEqual((await x.admin("select name, secret from vault.secrets order by 1")).rows, [{ name: "litrogo_cron", secret: C }, { name: "litrogo_url", secret: "https://xyz.supabase.co" }]);
  assert.deepEqual((await x.admin("select jobname, active from cron.job order by 1")).rows, [{ jobname: "ajena", active: true }, { jobname: "litrogo-importar-precios", active: true }], "la que no es de LitroGo no se toca");
  assert.equal((await x.uno("select to_regclass('pg_temp.litrogo_programar') t")).t, null);
});
