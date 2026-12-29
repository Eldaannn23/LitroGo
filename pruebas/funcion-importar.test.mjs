// Ejecuta la Edge Function de verdad (con Deno) contra la base de pruebas.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { crearBase } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const madrid = (ms) => new Date(ms).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(",", "");
const cruda = (id, g95 = "1,500", extra = {}) => ({ IDEESS: String(id), "Rótulo": "REPSOL", "Dirección": "CALLE " + id, Localidad: "MADRID", Municipio: "Madrid", IDMunicipio: "4354", Provincia: "MADRID", "C.P.": "28001", Latitud: "40,400000", "Longitud (WGS84)": "-3,700000", Horario: "L-D: 24H", "Tipo Venta": "P", Margen: "D", "Precio Gasolina 95 E5": g95, "Precio Gasoleo A": "1,400", ...extra });
let base, sb, minis, proc, url, respuesta;

before(async () => {
  base = await crearBase(); sb = await crearServidor(base);
  minis = createServer((_, res) => { res.writeHead(respuesta.st || 200, { "Content-Type": "application/json" }); res.end(JSON.stringify(respuesta)); });
  await new Promise((ok) => minis.listen(0, "127.0.0.1", ok));
  proc = spawn(process.execPath, [raiz + "node_modules/deno/bin.cjs", "run", "--no-lock", "--node-modules-dir=none", "--allow-net", "--allow-env", "--allow-read", raiz + "supabase/functions/importar-precios/index.ts"], {
    cwd: fileURLToPath(new URL("../supabase/functions/importar-precios", import.meta.url)),
    env: { ...process.env, DENO_SERVE_ADDRESS: "tcp:127.0.0.1:8791", CRON_SECRET: "secreto", SUPABASE_URL: sb.url, SUPABASE_SERVICE_ROLE_KEY: sb.claveServidor, MIN_ESTACIONES: "3", MINISTERIO_API: `http://127.0.0.1:${minis.address().port}/` },
  });
  let log = ""; proc.stderr.on("data", (d) => (log += d)); proc.stdout.on("data", (d) => (log += d));
  url = "http://127.0.0.1:8791/";
  for (let i = 0; i < 200; i++) { try { await fetch(url); return; } catch { if (proc.exitCode !== null) break; await new Promise((r) => setTimeout(r, 200)); } }
  throw new Error("La función no arrancó: " + log);
}, { timeout: 60000 });
after(() => { proc?.kill(); minis?.close(); sb?.cerrar(); });

const llamar = async (s = "secreto") => { const r = await fetch(url, { method: "POST", headers: { "x-litrogo-cron": s } }); return { st: r.status, j: await r.json() }; };
const lista = (l, fecha = madrid(Date.now() - 60000), res = "OK") => ({ Fecha: fecha, ListaEESSPrecio: l, ResultadoConsulta: res });
const precio = async () => Number((await base.admin("select precio from precios_actuales where gasolinera_id = '1' and combustible_id = 'g95'")).rows[0]?.precio);

test("sin el secreto correcto no hace nada", async () => {
  assert.equal((await llamar("otro")).st, 401);
  assert.equal((await llamar("")).st, 401);
  assert.equal(sb.peticiones.length, 0);
});
test("importa precios, descarta coordenadas imposibles y admite repetidas", async () => {
  respuesta = lista([cruda(1), cruda(1), cruda(2), cruda(3, "1,600", { Latitud: "0,000000" })], madrid(Date.now() - 3600000));
  const r = await llamar();
  assert.equal(r.st, 200, JSON.stringify(r.j)); assert.equal(r.j.descartadas, 1);
  assert.ok(Math.abs(Date.parse(r.j.fecha) - (Date.now() - 3600000)) < 60000, "hora de Madrid bien convertida");
  assert.equal(await precio(), 1.5);
});
test("respuestas malas (caída, incompleta, sin fecha, antigua) no tocan los precios y quedan registradas", async () => {
  const buenas = [cruda(1, "0,999"), cruda(2), cruda(3)];
  for (const [mala, motivo] of [[{ st: 503 }, /503/], [lista(buenas.slice(0, 2)), /incompleta/], [lista(buenas, undefined, "ERROR"), /incompleta/], [lista(buenas, ""), /fecha/], [lista(buenas, "01/01/2026 10:00:00"), /antiguos/]]) {
    respuesta = mala; const r = await llamar();
    assert.equal(r.st, 502); assert.match(r.j.error, motivo); assert.equal(await precio(), 1.5);
  }
  assert.equal(Number((await base.admin("select count(*) from importaciones where error is not null")).rows[0].count), 5);
});
test("se recupera en la siguiente ejecución y guarda el historial", async () => {
  respuesta = lista([cruda(1, "1,450"), cruda(2), cruda(3)]);
  assert.equal((await llamar()).st, 200); assert.equal(await precio(), 1.45);
  assert.equal(Number((await base.admin("select count(*) from historial_precios where gasolinera_id = '1' and combustible_id = 'g95'")).rows[0].count), 2);
});
