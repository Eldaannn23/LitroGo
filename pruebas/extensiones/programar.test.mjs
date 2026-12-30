// supabase/programar_importacion.sql y las migraciones con pg_cron, pg_net y Vault DE VERDAD: los de la imagen oficial supabase/postgres.
// Es la base de datos que usa Supabase, pero NO un proyecto de Supabase: no prueba su API, Auth, los correos ni el alojamiento de la función.
//   docker run -d --name base --network host -e POSTGRES_PASSWORD=prueba supabase/postgres:17.12.0.013
//   PG_SUPABASE=postgres://postgres:prueba@127.0.0.1:5432/postgres npm run test:extensiones
// Necesita una base RECIÉN creada: comprueba también la primera instalación. Sin PG_SUPABASE sale como NO EJECUTADA.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { abrirBase } from "../ayuda/base.mjs";
import { crearServidor } from "../ayuda/servidor.mjs";
import { arrancarFuncion, cruda, lista, madrid } from "../ayuda/funcion.mjs";

const PG = process.env.PG_SUPABASE, skip = !PG && "NO EJECUTADA: falta PG_SUPABASE (la imagen supabase/postgres, recién arrancada)";
const leer = (r) => readFileSync(new URL("../../supabase/" + r, import.meta.url), "utf8"), PUERTO = 8797, A = "a".repeat(40), C = "c".repeat(40);
/** Otra "función" en este equipo, para las respuestas que la de verdad no da. */
const FALSA = 8798, RESPUESTAS = {
  noExiste: [404, '{"code":"NOT_FOUND","message":"Requested function was not found"}', /No existe la función/], jwt: [401, '{"code":"UNAUTHORIZED_NO_AUTH_HEADER"}', /Verify JWT/], error: [500, "Internal Server Error", /ha fallado \(500\)/],
  arranque: [503, '{"code":"BOOT_ERROR"}', /ha fallado \(503\)/], base: [500, '{"comprobacion":"litrogo","base":false}', /secreto es correcto.*migraciones/], vieja: [200, '{"ok":true}', /versión anterior/], lenta: [0, "", /no ha contestado en 20 segundos/],
};
let modo = "noExiste"; const falsa = createServer((q, r) => {
  q.resume(); if (modo === "lenta") return; // acepta la conexión y no contesta nunca
  const [st, txt] = modo === "nueva" ? (q.headers["x-litrogo-cron"] === C ? [200, '{"comprobacion":"litrogo","base":true}'] : [401, '{"error":"no autorizado"}']) : RESPUESTAS[modo]; r.writeHead(st, { "Content-Type": "application/json" }).end(txt);
});
let b, editor, sb, fn; const vivo = setInterval(() => {}, 1000);
const uno = async (q, p) => (await b.admin(q, p)).rows[0], filas = async (q) => (await b.admin(q)).rows;
/** El guion tal cual, con los valores puestos. Solo se cambia la forma de la dirección, porque aquí la función está en este equipo. */
const correr = async (secreto, url = `http://127.0.0.1:${PUERTO}`, local = true) => {
  let sql = leer("programar_importacion.sql"); const forma = "'^https://[a-z0-9-]+\\.supabase\\.co$'"; assert.ok(sql.includes(forma)); if (local) sql = sql.replace(forma, () => "'^http://127\\.0\\.0\\.1:\\d+$'");
  sql = sql.replace(/https:\/\/TU-PROYECTO\.supabase\.co(?=', )/, url).replace(/'CAMBIA-ESTE-SECRETO'(?= +--)/, `'${secreto}'`); assert.ok(sql.includes(`'${secreto}'`) && sql.includes(`'${url}'`));
  let r; try { r = await editor.pg.exec(sql); } catch (e) { assert.fail("error de PostgreSQL, y con él el secreto en los registros: " + e.message); }
  const t = r.at(-1).rows[0].resultado; if (!/^Programada: /.test(t)) { assert.match(t, /^NO PROGRAMADA\. /); throw new Error(t); } return r;
};
const extensiones = async () => (await filas("select extname from pg_extension where extname in ('pg_cron', 'pg_net') order by 1")).map((x) => x.extname);
const programadas = () => filas("select jobname, schedule, active from cron.job where command like '%importar-precios%'"), secretos = async () => Object.fromEntries((await filas("select name, decrypted_secret s from vault.decrypted_secrets where name like 'litrogo%'")).map((x) => [x.name, x.s]));
const PROGRAMADA = [{ jobname: "litrogo-importar-precios", schedule: "*/30 * * * *", active: true }];
/** El secreto no se queda ni en la conexión, ni en una tabla temporal, ni en la cola de pg_net. */
const sinRastro = async (s) => {
  assert.ok(!((await editor.admin("select current_setting('litrogo.programar', true) v")).rows[0].v || "").includes(s), "el secreto se queda en la conexión");
  assert.equal((await uno("select count(*)::int n from pg_class where relpersistence = 't' and relkind = 'r'")).n, 0, "hay tablas temporales"); assert.equal((await uno("select count(*)::int n from net.http_request_queue")).n, 0, "queda una petición en la cola de pg_net");
};
const hasta = async (f, que, s = 60) => { for (const t = Date.now(); Date.now() - t < s * 1000;) { const r = await f(); if (r) return r; await new Promise((ok) => setTimeout(ok, 500)); } assert.fail("no ha pasado en " + s + " s: " + que); };
const poner = (g95, min) => (fn.respuesta = lista([1, 2, 3].map((i) => cruda(i, g95)), madrid(Date.now() - min * 60000)));
before(async () => {
  if (skip) return; await new Promise((ok) => falsa.listen(FALSA, "127.0.0.1", ok)); b = await abrirBase(PG); editor = await abrirBase(PG); /* como el SQL Editor: su propia conexión, porque el script espera a que la función consulte la base */ sb = await crearServidor(b);
  fn = await arrancarFuncion(sb, { puerto: PUERTO, env: { CRON_SECRET: A } });
}, { timeout: 90000 });
after(() => { clearInterval(vivo); fn?.cerrar(); sb?.cerrar(); falsa.closeAllConnections(); falsa.close(); });

test("las migraciones se aplican en la base de Supabase con el rol postgres, que no es superusuario, y se pueden repetir", { skip }, async () => {
  console.log("   " + (await uno("select version() v")).v); assert.deepEqual(await uno("select current_user::text u, rolsuper s from pg_roles where rolname = current_user"), { u: "postgres", s: false });
  const m = readdirSync(new URL("../../supabase/migraciones/", import.meta.url)).sort(); await b.pg.exec(leer("migraciones/" + m[0])); await b.pg.exec(leer("semillas.sql"));
  for (let i = 0; i < 2; i++) for (const f of m.slice(1)) await b.pg.exec(leer("migraciones/" + f));
});
test("valores mal puestos: no cambia nada, ni activa las extensiones", { skip }, async () => {
  const antes = await extensiones(); await assert.rejects(correr(A, "https://TU-PROYECTO.supabase.co", false), /TU-PROYECTO/); await assert.rejects(correr("corto"), /secreto/); assert.deepEqual(await extensiones(), antes); assert.deepEqual(await secretos(), {});
});
test("primera instalación con un secreto que no es el de la función: no programa ni guarda nada, y dice que pg_net se queda activada", { skip, timeout: 90000 }, async () => {
  assert.deepEqual(await extensiones(), []); await assert.rejects(correr(C), (e) => /NO es el mismo que CRON_SECRET/.test(e.message) && /No se ha programado nada/.test(e.message) && /pg_net se ha quedado activada/.test(e.message) && !e.message.includes(C));
  assert.deepEqual(await extensiones(), ["pg_net"], "pg_cron no se activa hasta que todo está comprobado"); assert.equal((await uno("select to_regclass('cron.job') t")).t, null); assert.deepEqual(await secretos(), {}); await sinRastro(C);
  // y la segunda vez que falla ya no dice que la ha activado
  await assert.rejects(correr(C), (e) => /NO es el mismo/.test(e.message) && !/pg_net/.test(e.message));
});
test("con la base recién hecha, una función que falla tampoco deja nada a medias", { skip, timeout: 90000 }, async () => {
  modo = "error"; await assert.rejects(correr(A, `http://127.0.0.1:${FALSA}`), RESPUESTAS.error[2]); assert.deepEqual(await extensiones(), ["pg_net"]); await sinRastro(A); assert.deepEqual(await secretos(), {});
});
test("primera instalación buena y segunda ejecución: una sola programación, y Vault con los valores", { skip, timeout: 90000 }, async () => {
  for (let i = 0; i < 2; i++) { const r = await correr(A); assert.match(r.at(-1).rows[0].resultado, /Programada/); assert.deepEqual(await programadas(), [{ jobname: "litrogo-importar-precios", schedule: "*/30 * * * *", active: true }]); assert.deepEqual(await secretos(), { litrogo_url: `http://127.0.0.1:${PUERTO}`, litrogo_cron: A }); await sinRastro(A); }
  assert.equal((await uno("select count(*)::int n from importaciones")).n, 0, "comprobar no importa precios");
  await b.admin("select cron.schedule('otra-vieja', '0 * * * *', 'select ''/functions/v1/importar-precios''')"); await b.admin("select cron.alter_job(jobid, active := false) from cron.job where jobname = 'litrogo-importar-precios'"); await correr(A);
  assert.deepEqual(await programadas(), [{ jobname: "litrogo-importar-precios", schedule: "*/30 * * * *", active: true }], "quita la repetida y reactiva la parada");
  await assert.rejects(correr(C), /NO es el mismo/); assert.equal((await secretos()).litrogo_cron, A, "un secreto equivocado no estropea la que funcionaba"); assert.equal((await programadas()).length, 1);
});
test("con una programación que funciona: la función no existe, da 401, 500 o 503, no contesta o no hay conexión, y sigue igual que estaba", { skip, timeout: 180000 }, async () => {
  const foto = async () => JSON.stringify([await filas("select jobid, jobname, schedule, command, username, active from cron.job order by 1"), await filas("select id, name, decrypted_secret, updated_at from vault.decrypted_secrets order by name")]), buena = await foto(); assert.deepEqual(await programadas(), PROGRAMADA);
  for (const [k, [, , dice]] of Object.entries(RESPUESTAS)) { modo = k; await assert.rejects(correr(A, `http://127.0.0.1:${FALSA}`), (e) => dice.test(e.message) && /sigue igual/.test(e.message) && !e.message.includes(A), k); assert.equal(await foto(), buena, k); await sinRastro(A); }
  await assert.rejects(correr(A, "http://127.0.0.1:9"), /No se ha podido llamar a la función/); assert.equal(await foto(), buena, "sin conexión"); await sinRastro(A);
});
test("cambio de secreto y de dirección: siempre una sola programación, con los valores nuevos", { skip, timeout: 90000 }, async () => {
  modo = "nueva"; await correr(C, `http://127.0.0.1:${FALSA}`); assert.deepEqual(await programadas(), PROGRAMADA); assert.deepEqual(await secretos(), { litrogo_url: `http://127.0.0.1:${FALSA}`, litrogo_cron: C });
  await correr(A); assert.deepEqual(await programadas(), PROGRAMADA); assert.deepEqual(await secretos(), { litrogo_url: `http://127.0.0.1:${PUERTO}`, litrogo_cron: A });
});
test("después de todos esos fallos, el secreto no está en los registros de PostgreSQL ni en las estadísticas de consultas", { skip, timeout: 60000 }, async () => {
  const CAJA = "base", docker = (...a) => { const r = spawnSync("docker", a, { encoding: "utf8", maxBuffer: 1e9 }); assert.equal(r.error, undefined); return r.stdout + r.stderr; };
  const registros = () => docker("logs", CAJA) + docker("exec", "-u", "0", CAJA, "sh", "-c", "find /var/log /var/lib/postgresql /etc/postgresql* -type f \\( -name '*.log' -o -name '*.csv' -o -name '*.json' \\) -exec cat {} + 2>/dev/null");
  // primero, que se está mirando donde toca: un error a propósito sí tiene que aparecer, con su consulta
  await assert.rejects(b.admin("select 'marca_de_control_x7' || (1/0)::text")); await hasta(() => registros().includes("marca_de_control_x7"), "el error de control en los registros", 20);
  const todo = registros(); for (const s of [A, C]) assert.ok(!todo.includes(s), "el secreto está en los registros");
  const est = (await uno("select n.nspname s from pg_extension e join pg_namespace n on n.oid = e.extnamespace where extname = 'pg_stat_statements'"))?.s; assert.ok(est, "falta pg_stat_statements");
  const c = await filas(`select query from "${est}".pg_stat_statements`); assert.ok(c.some((x) => /valores_leidos/.test(x.query)), "las estadísticas no han visto el guion"); assert.ok(!c.some((x) => x.query.includes(A) || x.query.includes(C)), "el secreto está en las estadísticas de consultas");
});
test("si la petición se queda sin salir, el guion la puede borrar de la cola de pg_net", { skip }, async () => {
  assert.ok((await uno("select has_table_privilege('net.http_request_queue', 'delete') p")).p, "postgres no puede borrar de la cola: el secreto se quedaría ahí");
});
test("pg_cron lanza la importación de verdad, a su hora, y los precios se publican", { skip, timeout: 120000 }, async () => {
  poner("1,459", 30); await b.admin("select cron.alter_job(jobid, schedule := '5 seconds') from cron.job where jobname = 'litrogo-importar-precios'"); // la misma programación, solo que sin esperar media hora
  const f = await hasta(() => uno("select estaciones, precios from importaciones where error is null order by id desc limit 1"), "importación lanzada por pg_cron", 90); assert.deepEqual(f, { estaciones: 3, precios: 6 });
  assert.equal((await uno("select precio::text p from precios_actuales where gasolinera_id = '1' and combustible_id = 'g95'")).p, "1.459");
  const d = await hasta(() => uno("select status from cron.job_run_details where status <> 'running' order by start_time desc limit 1"), "registro de pg_cron"); assert.equal(d.status, "succeeded"); await b.admin("select cron.unschedule('litrogo-importar-precios')"); assert.deepEqual(await programadas(), []);
});
