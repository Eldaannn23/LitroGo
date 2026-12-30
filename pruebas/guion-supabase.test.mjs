// Comprueba que el guion para un Supabase real funciona, ejecutándolo contra el servidor SIMULADO. No sustituye a la prueba real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { crearBase, estacion } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";
const guion = fileURLToPath(new URL("./con-internet/supabase.test.mjs", import.meta.url));
const ejecutar = (env) => new Promise((ok) => { const e = { ...process.env, ...env }; delete e.NODE_TEST_CONTEXT; execFile(process.execPath, ["--test", "--test-reporter=spec", guion], { env: e }, (err, out) => ok({ codigo: err?.code || 0, out })); });

const preparar = async () => { const base = await crearBase(), sb = await crearServidor(base); await base.importar(Array.from({ length: 12 }, (_, i) => estacion(i + 1))); return { base, sb, env: { SUPABASE_URL: sb.url, SUPABASE_CLAVE_PUBLICA: "publica-de-prueba", SUPABASE_CLAVE_SERVIDOR: sb.claveServidor, SUPABASE_SIMULADO: "1", SUPABASE_WEB: "" } }; };
const contarFilas = async (base, tabla) => Number((await base.admin(`select count(*) from ${tabla}`)).rows[0].count);

test("el guion de Supabase pasa contra el simulador, lo dice, y no deja nada ni escribe la dirección o las claves", async () => {
  const { base, sb, env } = await preparar(); await base.usuario("litrogo-prueba-00000000-0000-4000-8000-000000000000@example.com");   // de una ejecución cortada
  const r = await ejecutar(env); sb.cerrar();
  assert.equal(r.codigo, 0, r.out); assert.match(r.out, /SIMULADO: esto NO prueba/); assert.match(r.out, /pass 8/); assert.match(r.out, /skipped 0/);
  for (const x of ["auth.users", "turnos", "importaciones_en_curso"]) assert.equal(await contarFilas(base, x), 0, x);
  for (const x of [env.SUPABASE_URL, env.SUPABASE_CLAVE_PUBLICA, env.SUPABASE_CLAVE_SERVIDOR]) assert.ok(!r.out.includes(x), "sale en los registros");
});
test("se niega a tocar un proyecto con cuentas de otros o el de la web, y falla si no puede limpiar", async () => {
  const { base, sb, env } = await preparar(), id = await base.usuario("persona@ejemplo.test");
  const ajena = await ejecutar(env); assert.notEqual(ajena.codigo, 0); assert.match(ajena.out, /NO EJECUTADA, y no se ha tocado nada: tiene 1 cuentas/); assert.match(ajena.out, /pass 0/); assert.ok(!ajena.out.includes("persona@"), "ni enseña de quién son");
  assert.deepEqual((await base.admin("select id from auth.users")).rows, [{ id }], "sigue la suya y no hay ninguna más"); assert.ok(!sb.peticiones.some((x) => /^(POST|PATCH|DELETE)/.test(x)), "no ha escrito nada"); await base.admin("delete from auth.users");
  const web = await ejecutar({ ...env, SUPABASE_WEB: sb.url }); assert.notEqual(web.codigo, 0); assert.match(web.out, /es el proyecto de la web/); assert.equal(await contarFilas(base, "auth.users"), 0);
  const otra = await ejecutar({ ...env, SUPABASE_SIMULADO: "" }); assert.notEqual(otra.codigo, 0); assert.match(otra.out, /no es la dirección de un proyecto de Supabase/, "una dirección cualquiera no se puede dar por Supabase real");
  await base.admin("create function no_borrar() returns trigger language plpgsql as $$ begin raise exception 'no se puede borrar'; end $$"); await base.admin("create trigger no_borrar before delete on auth.users for each row execute function no_borrar()");
  const sucia = await ejecutar(env); sb.cerrar(); assert.notEqual(sucia.codigo, 0); assert.match(sucia.out, /✖ no queda ningún dato de prueba/); assert.match(sucia.out, /han quedado datos de prueba sin borrar/);
});
test("sin credenciales, o si falta alguna, no se da por aprobado: sale como omitido", async () => {
  const todas = { SUPABASE_URL: "https://x", SUPABASE_CLAVE_PUBLICA: "x", SUPABASE_CLAVE_SERVIDOR: "x" };
  for (const falta of [Object.keys(todas), ["SUPABASE_URL"], ["SUPABASE_CLAVE_PUBLICA"], ["SUPABASE_CLAVE_SERVIDOR"]]) {
    const r = await ejecutar({ ...todas, ...Object.fromEntries(falta.map((k) => [k, ""])) }); assert.match(r.out, /NO EJECUTADA/); assert.match(r.out, /pass 0/); assert.match(r.out, /skipped 8/);
  }
});
