// Comprueba que el guion para un Supabase real funciona, ejecutándolo contra el servidor SIMULADO. No sustituye a la prueba real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { crearBase, estacion } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";
const guion = fileURLToPath(new URL("./con-internet/supabase.test.mjs", import.meta.url));
const ejecutar = (env) => new Promise((ok) => { const e = { ...process.env, ...env }; delete e.NODE_TEST_CONTEXT; execFile(process.execPath, ["--test", "--test-reporter=spec", guion], { env: e }, (err, out) => ok({ codigo: err?.code || 0, out })); });

test("el guion de Supabase pasa contra el simulador, lo dice, y no deja usuarios", async () => {
  const base = await crearBase(), sb = await crearServidor(base); await base.importar(Array.from({ length: 12 }, (_, i) => estacion(i + 1)));
  const r = await ejecutar({ SUPABASE_URL: sb.url, SUPABASE_CLAVE_PUBLICA: "publica", SUPABASE_CLAVE_SERVIDOR: sb.claveServidor, SUPABASE_SIMULADO: "1" }); sb.cerrar();
  assert.equal(r.codigo, 0, r.out); assert.match(r.out, /SIMULADO: esto NO prueba/); assert.match(r.out, /pass 4/); assert.equal(Number((await base.admin("select count(*) from auth.users")).rows[0].count), 0);
});
test("sin credenciales no se da por aprobado: sale como omitido", async () => {
  const r = await ejecutar({ SUPABASE_URL: "", SUPABASE_CLAVE_PUBLICA: "", SUPABASE_CLAVE_SERVIDOR: "" }); assert.match(r.out, /NO EJECUTADA/); assert.match(r.out, /pass 0/); assert.match(r.out, /skipped 4/);
});
