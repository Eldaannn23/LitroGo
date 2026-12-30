// Arranca la Edge Function de verdad (Deno) con una base y un Ministerio de pruebas. Usa los paquetes de node_modules.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";

const raiz = fileURLToPath(new URL("../..", import.meta.url));
/** El programa de Deno, sin pasar por "deno/bin.cjs": en Linux, al cerrar ese intermediario Deno se queda abierto y las pruebas no terminan. */
function programaDeno() {
  const directo = raiz + "node_modules/deno/deno" + (process.platform === "win32" ? ".exe" : "");
  return existsSync(directo) ? directo : createRequire(import.meta.url)("deno/install_api.cjs").runInstall();
}
export async function arrancarFuncion(sb, { puerto, env = {}, red = "", opciones = [] }) {
  const f = { respuesta: { st: 503 } };
  const minis = createServer((_, res) => { res.writeHead(f.respuesta.st || 200, { "Content-Type": "application/json" }); res.end(JSON.stringify(f.respuesta)); });
  await new Promise((ok) => minis.listen(0, "127.0.0.1", ok));
  const proc = spawn(programaDeno(), ["run", "--no-lock", "--cached-only", "--allow-net=127.0.0.1,localhost" + red, "--allow-env", "--allow-read", "--allow-sys", ...opciones, raiz + "supabase/functions/importar-precios/index.ts"], {
    cwd: raiz,
    env: { ...process.env, DENO_SERVE_ADDRESS: "tcp:127.0.0.1:" + puerto, CRON_SECRET: "secreto", SUPABASE_URL: sb.url, SUPABASE_SERVICE_ROLE_KEY: sb.claveServidor, MIN_ESTACIONES: "3", LOTE: "2", MINISTERIO_API: `http://127.0.0.1:${minis.address().port}/`, ...env },
  });
  let log = ""; proc.stderr.on("data", (d) => (log += d)); proc.stdout.on("data", (d) => (log += d));
  const url = `http://127.0.0.1:${puerto}/`;
  f.llamar = async (s = "secreto") => { const r = await fetch(url, { method: "POST", headers: { "x-litrogo-cron": s } }); return { st: r.status, j: await r.json() }; };
  f.registro = () => log;
  f.cerrar = () => { proc.kill(); minis.close(); };
  for (let i = 0; i < 200; i++) { try { await fetch(url); return f; } catch { if (proc.exitCode !== null) break; await new Promise((r) => setTimeout(r, 200)); } }
  f.cerrar(); throw new Error("La función no arrancó: " + log);
}
const madrid = (ms) => new Date(ms).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(",", "");
export { madrid };
export const cruda = (id, g95 = "1,500", extra = {}) => ({ IDEESS: String(id), "Rótulo": "REPSOL", "Dirección": "CALLE " + id, Localidad: "MADRID", Municipio: "Madrid", IDMunicipio: "4354", Provincia: "MADRID", "C.P.": "28001", Latitud: "40,400000", "Longitud (WGS84)": "-3,700000", Horario: "L-D: 24H", "Tipo Venta": "P", Margen: "D", "Precio Gasolina 95 E5": g95, "Precio Gasoleo A": "1,400", ...extra });
export const lista = (l, fecha = madrid(Date.now() - 1000), res = "OK") => ({ Fecha: fecha, ListaEESSPrecio: l, ResultadoConsulta: res });
