// supabase/programar_importacion.sql y las migraciones con pg_cron, pg_net y Vault DE VERDAD: los de la imagen oficial supabase/postgres.
// Es la base de datos que usa Supabase, pero NO un proyecto de Supabase: no prueba su API, Auth, los correos ni el alojamiento de la función.
//   docker run -d --network host -e POSTGRES_PASSWORD=prueba supabase/postgres:17.12.0.013
//   PG_SUPABASE=postgres://postgres:prueba@127.0.0.1:5432/postgres npm run test:extensiones
// Necesita una base RECIÉN creada: comprueba también la primera instalación. Sin PG_SUPABASE sale como NO EJECUTADA.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { abrirBase } from "../ayuda/base.mjs";
import { crearServidor } from "../ayuda/servidor.mjs";
import { arrancarFuncion, cruda, lista, madrid } from "../ayuda/funcion.mjs";

const PG = process.env.PG_SUPABASE, skip = !PG && "NO EJECUTADA: falta PG_SUPABASE (la imagen supabase/postgres, recién arrancada)";
const leer = (r) => readFileSync(new URL("../../supabase/" + r, import.meta.url), "utf8"), PUERTO = 8797, A = "a".repeat(40), C = "c".repeat(40);
let b, editor, sb, fn; const vivo = setInterval(() => {}, 1000);
const uno = async (q, p) => (await b.admin(q, p)).rows[0], filas = async (q) => (await b.admin(q)).rows;
/** El guion tal cual, con los valores puestos. Solo se cambia la forma de la dirección, porque aquí la función está en este equipo. */
const correr = async (secreto, url = `http://127.0.0.1:${PUERTO}`, local = true) => {
  let sql = leer("programar_importacion.sql"); const forma = "'^https://[a-z0-9-]+\\.supabase\\.co$'"; assert.ok(sql.includes(forma)); if (local) sql = sql.replace(forma, () => "'^http://127\\.0\\.0\\.1:\\d+$'");
  sql = sql.replace(/https:\/\/TU-PROYECTO\.supabase\.co(?=';)/, url).replace(/'CAMBIA-ESTE-SECRETO'(?=;)/, `'${secreto}'`);
  try { return await editor.pg.exec(sql); } catch (e) { await editor.pg.exec("rollback").catch(() => {}); throw e; }
};
const extensiones = async () => (await filas("select extname from pg_extension where extname in ('pg_cron', 'pg_net') order by 1")).map((x) => x.extname);
const programadas = () => filas("select jobname, schedule, active from cron.job where command like '%importar-precios%'"), secretos = async () => Object.fromEntries((await filas("select name, decrypted_secret s from vault.decrypted_secrets where name like 'litrogo%'")).map((x) => [x.name, x.s]));
const hasta = async (f, que, s = 60) => { for (const t = Date.now(); Date.now() - t < s * 1000;) { const r = await f(); if (r) return r; await new Promise((ok) => setTimeout(ok, 500)); } assert.fail("no ha pasado en " + s + " s: " + que); };
const poner = (g95, min) => (fn.respuesta = lista([1, 2, 3].map((i) => cruda(i, g95)), madrid(Date.now() - min * 60000)));
before(async () => {
  if (skip) return; b = await abrirBase(PG); editor = await abrirBase(PG); /* como el SQL Editor: su propia conexión, porque el script espera a que la función consulte la base */ sb = await crearServidor(b);
  fn = await arrancarFuncion(sb, { puerto: PUERTO, env: { CRON_SECRET: A } });
}, { timeout: 90000 });
after(() => { clearInterval(vivo); fn?.cerrar(); sb?.cerrar(); });

test("las migraciones se aplican en la base de Supabase con el rol postgres, que no es superusuario, y se pueden repetir", { skip }, async () => {
  console.log("   " + (await uno("select version() v")).v); assert.deepEqual(await uno("select current_user::text u, rolsuper s from pg_roles where rolname = current_user"), { u: "postgres", s: false });
  const m = readdirSync(new URL("../../supabase/migraciones/", import.meta.url)).sort(); await b.pg.exec(leer("migraciones/" + m[0])); await b.pg.exec(leer("semillas.sql"));
  for (let i = 0; i < 2; i++) for (const f of m.slice(1)) await b.pg.exec(leer("migraciones/" + f));
});
test("valores mal puestos: no cambia nada, ni activa las extensiones", { skip }, async () => {
  const antes = await extensiones(); await assert.rejects(correr(A, "https://TU-PROYECTO.supabase.co", false), /TU-PROYECTO/); await assert.rejects(correr("corto"), /secreto/); assert.deepEqual(await extensiones(), antes); assert.deepEqual(await secretos(), {});
});
test("primera instalación con un secreto que no es el de la función: no programa ni guarda nada", { skip, timeout: 90000 }, async () => {
  await assert.rejects(correr(C), /NO es el mismo que CRON_SECRET/); assert.deepEqual(await extensiones(), ["pg_cron", "pg_net"]); assert.deepEqual(await programadas(), []); assert.deepEqual(await secretos(), {});
});
test("primera instalación buena y segunda ejecución: una sola programación, y Vault con los valores", { skip, timeout: 90000 }, async () => {
  for (let i = 0; i < 2; i++) { const r = await correr(A); assert.match(r.at(-1).rows[0].resultado, /Programada/); assert.deepEqual(await programadas(), [{ jobname: "litrogo-importar-precios", schedule: "*/30 * * * *", active: true }]); assert.deepEqual(await secretos(), { litrogo_url: `http://127.0.0.1:${PUERTO}`, litrogo_cron: A }); }
  assert.equal((await uno("select count(*)::int n from importaciones")).n, 0, "comprobar no importa precios");
  await b.admin("select cron.schedule('otra-vieja', '0 * * * *', 'select ''/functions/v1/importar-precios''')"); await b.admin("select cron.alter_job(jobid, active := false) from cron.job where jobname = 'litrogo-importar-precios'"); await correr(A);
  assert.deepEqual(await programadas(), [{ jobname: "litrogo-importar-precios", schedule: "*/30 * * * *", active: true }], "quita la repetida y reactiva la parada");
  await assert.rejects(correr(C), /NO es el mismo/); assert.equal((await secretos()).litrogo_cron, A, "un secreto equivocado no estropea la que funcionaba"); assert.equal((await programadas()).length, 1);
});
test("pg_cron lanza la importación de verdad, a su hora, y los precios se publican", { skip, timeout: 120000 }, async () => {
  poner("1,459", 30); await b.admin("select cron.alter_job(jobid, schedule := '5 seconds') from cron.job where jobname = 'litrogo-importar-precios'"); // la misma programación, solo que sin esperar media hora
  const f = await hasta(() => uno("select estaciones, precios from importaciones where error is null order by id desc limit 1"), "importación lanzada por pg_cron", 90); assert.deepEqual(f, { estaciones: 3, precios: 6 });
  assert.equal((await uno("select precio::text p from precios_actuales where gasolinera_id = '1' and combustible_id = 'g95'")).p, "1.459");
  const d = await hasta(() => uno("select status from cron.job_run_details where status <> 'running' order by start_time desc limit 1"), "registro de pg_cron"); assert.equal(d.status, "succeeded"); await b.admin("select cron.unschedule('litrogo-importar-precios')"); assert.deepEqual(await programadas(), []);
});
