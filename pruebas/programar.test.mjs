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
      ('jwt', 401, '{"message":"Invalid JWT"}', null), ('no', 404, 'Not found', null), ('vieja', 200, '{"ok":true}', null), ('base', 500, '{"comprobacion":"litrogo","base":false}', null), ('rota', 500, 'Internal Server Error', null), ('arranque', 503, '{"code":"BOOT_ERROR"}', null),
      ('red', null, null, 'no se resuelve el nombre'), ('lenta', null, null, 'Timeout of 20000 ms reached')) x (m, a, b, c)
     where x.m = f.modo returning id into r;
    return coalesce(r, 0); end $$;`; // "muda": ni respuesta ni error, como si pg_net estuviera parada
const MODOS = [["jwt", /Verify JWT/], ["no", /No existe la función/], ["vieja", /versión anterior/], ["base", /secreto es correcto.*migraciones/], ["rota", /ha fallado \(500\)/], ["arranque", /ha fallado \(503\)/], ["red", /no se resuelve/], ["lenta", /no ha contestado en 20 segundos/], ["muda", /no ha contestado en 30 segundos/]];
async function crear() {
  const x = await crearBase(), sql = guion.replace(/execute 'create extension .*;/g, "").replace("pg_sleep(0.5)", "pg_sleep(0.01)"); await x.pg.exec(EXTENSIONES);
  x.uno = async (q) => (await x.admin(q)).rows[0];
  x.correr = async (url, s) => {
    const listo = url ? sql.replace(/https:\/\/TU-PROYECTO\.supabase\.co(?=', )/, url).replace(/'CAMBIA-ESTE-SECRETO'(?= +--)/, `'${s}'`) : sql; assert.ok(!url || (listo.includes(url) && listo.includes(s)));
    // ningún fallo puede ser un error de PostgreSQL: apuntaría en sus registros la consulta entera, con el secreto
    let r; try { r = await x.pg.exec(listo); } catch (e) { assert.fail("error de PostgreSQL, y con él el secreto en los registros: " + e.message); }
    const t = r.at(-1).rows[0].resultado; assert.ok(!s || !JSON.stringify(r).includes(s), "el secreto sale en los resultados"); if (!/^Programada: /.test(t)) { assert.match(t, /^NO PROGRAMADA\. /); throw new Error(t); } return r;
  };
  /** Ni en la memoria de la conexión ni en tablas temporales queda el secreto. */
  x.sinSecreto = async (s) => { assert.ok(!((await x.uno("select current_setting('litrogo.programar', true) v")).v || "").includes(s), "el secreto se queda en la conexión"); assert.equal((await x.uno("select count(*)::int n from pg_class where relpersistence = 't'")).n, 0); };
  x.foto = async () => JSON.stringify([(await x.admin("select name, secret from vault.secrets order by 1")).rows, (await x.admin("select jobid::int, jobname, schedule, active, command from cron.job order by 1")).rows]);
  return x;
}

test("con valores mal puestos no se toca nada: ni las extensiones, ni la función", async () => {
  assert.equal(guion.match(/^\s*create extension/gim), null, "ninguna extensión fuera del bloque que revisa los valores");
  const donde = (t) => { assert.equal(guion.split(t).length, 2, t); return guion.indexOf(t); };
  assert.ok(donde("'create extension if not exists pg_net'") > donde("'Falta la extensión supabase_vault"), "pg_net, después de revisar los valores"); assert.ok(donde("'create extension if not exists pg_cron'") > donde("if v_problema is null then\n"), "pg_cron, solo si el secreto es el de la función");
  const x = await crear(), antes = await x.foto(); await assert.rejects(x.correr(), /TU-PROYECTO/);
  for (const [u, s, m] of [["http://abc.supabase.co", A, /dirección/], ["https://abc.supabase.co.malo.com", A, /dirección/], ["https://abc.supabase.co/functions", A, /dirección/], [URL_A, "corto", /secreto/], [URL_A, "CAMBIA-ESTE-SECRETO", /secreto/], [URL_A, "a".repeat(20) + " " + "a".repeat(20), /secreto/], [URL_A, "ñ".repeat(40), /secreto/]]) await assert.rejects(x.correr(u, s), m, u + " " + s);
  assert.equal(await x.foto(), antes); assert.equal((await x.uno("select llamadas n from funcion")).n, 0);
});
test("si el secreto no es el de la función, o la función no responde bien, no se programa y se dice por qué", async () => {
  const x = await crear(), antes = await x.foto(); await assert.rejects(x.correr(URL_A, C), /NO es el mismo que CRON_SECRET/);
  await x.sinSecreto(C);
  for (const [modo, m] of MODOS) { await x.admin("update funcion set modo = $1", [modo]); await assert.rejects(x.correr(URL_A, A), (e) => m.test(e.message) && /No se ha programado nada/.test(e.message) && !e.message.includes(A), modo); await x.sinSecreto(A); }
  assert.equal(await x.foto(), antes);
});
test("con una programación que funciona, ningún fallo la cambia, la duplica ni la pierde", async () => {
  const x = await crear(); await x.correr(URL_A, A); await x.sinSecreto(A); const buena = await x.foto();
  await assert.rejects(x.correr("https://xyz.supabase.co", C), /NO es el mismo/); assert.equal(await x.foto(), buena, "secreto distinto");
  for (const [modo, m] of MODOS) { await x.admin("update funcion set modo = $1", [modo]); await assert.rejects(x.correr("https://xyz.supabase.co", A), m, modo); assert.equal(await x.foto(), buena, modo); }
  // la función contesta bien, pero falla algo de lo que viene después: Vault, la programación o la comprobación final
  await x.admin("update funcion set modo = 'bien', secreto = $1", [C]); await x.admin("insert into cron.job (jobname, schedule, command) values ('repetida', '0 * * * *', '/functions/v1/importar-precios')"); const conDos = await x.foto();
  for (const [f, cuerpo, m] of [["vault.update_secret(i uuid, a text, b text, c text) returns void", "begin raise exception 'vault averiado'; end", /vault averiado/], ["vault.update_secret(i uuid, a text, b text, c text) returns void", "begin end", /Vault no ha guardado bien/], ["cron.schedule(a text, b text, c text) returns bigint", "begin raise exception 'cron averiado'; end", /cron averiado/], ["cron.schedule(a text, b text, c text) returns bigint", "begin return 0; end", /una sola programación activa|Tendría que haber/]]) {
    const firma = f.split(" returns")[0].replace(/(\w+) (uuid|text)/g, "$2"), antes = (await x.uno(`select pg_get_functiondef('${firma}'::regprocedure) d`)).d;
    if (/return 0/.test(cuerpo)) await x.admin("update cron.job set schedule = '0 0 * * *' where jobname like 'litrogo%'"); const foto = /return 0/.test(cuerpo) ? await x.foto() : conDos;
    await x.admin(`create or replace function ${f} language plpgsql as $f$ ${cuerpo} $f$`); await assert.rejects(x.correr("https://xyz.supabase.co", C), m); assert.equal(await x.foto(), foto, "se deshace entero: " + m); await x.sinSecreto(C); await x.admin(antes);
  }
  await x.correr("https://xyz.supabase.co", C); await x.sinSecreto(C); assert.equal((await x.uno("select count(*)::int n from cron.job")).n, 1, "arreglado, programa y quita la repetida");
});
test("ejecutado a trozos no programa nada", async () => {
  const x = await crear(), antes = await x.foto(), [, segunda, tercera] = guion.replace(/execute 'create extension .*;/g, "").split(/^-- -+\n-- (?:3 y 4\.|Decir cómo)/m).map((t) => "-- " + t);
  const dice = async () => (await x.pg.exec(tercera)).at(-1).rows[0].resultado;
  assert.match(await dice(), /^NO PROGRAMADA.*archivo entero/, "solo el final"); await x.pg.exec(segunda); assert.match(await dice(), /^NO PROGRAMADA.*archivo entero/, "sin la primera parte"); assert.equal(await x.foto(), antes);
  await x.correr(URL_A, A); const buena = await x.foto(); await x.pg.exec(segunda); assert.match(await dice(), /^NO PROGRAMADA/, "ni con lo que quedó de una vez que salió bien"); assert.equal(await x.foto(), buena);
});
test("el secreto no sale en ningún mensaje, aunque se ponga en el sitio de la dirección o lo repita quien falla", async () => {
  const x = await crear(); assert.equal(guion.match(/raise exception/g).length, 2, "solo los dos de dentro, que se recogen");
  await assert.rejects(x.correr(A, C), (e) => /dirección/.test(e.message) && !e.message.includes(A)); await x.sinSecreto(C); await x.sinSecreto(A);
  await x.admin("create or replace function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language plpgsql as $f$ begin raise exception 'averiado con %', headers; end $f$");
  await assert.rejects(x.correr(URL_A, A), (e) => /averiado/.test(e.message) && !e.message.includes(A)); await x.sinSecreto(A);
  // los dos valores, en un "select" y no en un bloque: es lo que hace que pg_stat_statements no los guarde
  for (const v of ["https://TU-PROYECTO.supabase.co',", "'CAMBIA-ESTE-SECRETO'  "]) { const i = guion.indexOf(v), antes = guion.slice(0, i); assert.ok(i > 0 && antes.lastIndexOf("select set_config(") > antes.lastIndexOf(";"), v); }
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
  await x.sinSecreto(C);
});
