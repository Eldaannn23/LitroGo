// Servidor estático (en /LitroGo/, como GitHub Pages) y Chrome real con la red externa controlada.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { chromium } from "playwright-core";

const raiz = new URL("../../", import.meta.url);
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".txt": "text/plain" };
export async function servir() {
  const s = createServer(async (req, res) => {
    const r = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/LitroGo\//, "") || "index.html";
    try { if (r.includes("..")) throw 0; const c = await readFile(new URL(r, raiz)); res.writeHead(200, { "Content-Type": TIPOS[extname(r)] || "application/octet-stream" }); res.end(c); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  return { url: `http://localhost:${s.address().port}/LitroGo/`, cerrar: () => { s.closeAllConnections(); s.close(); } };
}
export const abrirChrome = () => chromium.launch({ channel: "chrome", headless: true });

export const madrid = (ms) => new Date(ms).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).replace(",", "");
export const SOL = { lat: 40.4168, lon: -3.7038 };
const coma = (n) => (n == null ? "" : n.toFixed(6).replace(".", ","));
export const eess = (id, rotulo, km, g95, extra = {}) => ({ IDEESS: String(id), "Rótulo": rotulo, "Dirección": "CALLE PRUEBA " + id, Localidad: "MADRID", Municipio: "Madrid", IDMunicipio: "4354", IDProvincia: "28", Provincia: "MADRID", "C.P.": "28001",
  Latitud: coma(SOL.lat + km / 111.2), "Longitud (WGS84)": coma(SOL.lon), Horario: "L-D: 24H", "Tipo Venta": "P", Margen: "D", "Precio Gasolina 95 E5": g95 == null ? "" : g95.toFixed(3).replace(".", ","), "Precio Gasoleo A": "1,400", ...extra });
export const LISTA = () => [eess(1, "REPSOL", 1, 1.55), eess(2, "CEPSA", 2, 1.52), eess(3, "BALLENOIL", 3, 1.45), eess(4, "PLENERGY", 9.5, 1.44), eess(5, "SHELL", 4, 1.60, { Horario: "consultar" }),
  eess(6, 'MALA"><img src=x onerror=window.XSS=1>', 5, 1.58), eess(7, "GALP", 6, null), ...Array.from({ length: 45 }, (_, i) => eess(100 + i, "BP", 0.5 + i * 0.2, 1.61 + i / 1000))];

/** Red externa simulada. "red" se puede cambiar durante la prueba. */
export async function contexto(navegador, red = {}, opciones = {}) {
  Object.assign(red, { lista: LISTA(), fecha: Date.now() - 60000, ministerio: true, rutas: true, peticiones: [], ...red });
  const ctx = await navegador.newContext({ locale: "es-ES", timezoneId: "Europe/Madrid", viewport: { width: 1280, height: 850 }, serviceWorkers: "block", ...opciones });
  ctx.setDefaultTimeout(8000);
  const json = (r, c, status = 200) => r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(c) });
  await ctx.route(/^https:\/\//, async (r) => {
    const u = r.request().url(), h = new URL(u).hostname;
    red.peticiones.push(u);
    if (/serviciosmin|minetur/.test(h)) {
      if (!red.ministerio) return json(r, {}, 503);
      const hist = /Hist\/FiltroMunicipioProducto\/(\d\d)-(\d\d)-(\d{4})/.exec(u);
      if (hist) { const n = Math.round((Date.now() - Date.UTC(+hist[3], hist[2] - 1, +hist[1])) / 86400000); return json(r, { Fecha: "", ResultadoConsulta: "OK", ListaEESSPrecio: red.lista.slice(0, 5).map((e) => ({ IDEESS: e.IDEESS, PrecioProducto: (1.45 + n * 0.004).toFixed(3).replace(".", ",") })) }); }
      if (red.demora) await new Promise((ok) => setTimeout(ok, red.demora));
      const prov = /FiltroProvincia\/(\d+)/.exec(u)?.[1];
      return json(r, { Fecha: madrid(red.fecha), ResultadoConsulta: red.resultado || "OK", ListaEESSPrecio: !prov || prov === "28" ? red.lista : Array.from({ length: 6 }, (_, i) => eess(90000 + prov * 10 + i, "LEJANA", 60 + i, 1.4, { IDProvincia: prov })) });
    }
    if (h === "router.project-osrm.org") { if (!red.rutas) return r.abort(); const n = decodeURIComponent(new URL(u).pathname).split("/").pop().split(";").map((x) => x.split(",").map(Number)); const d = n.map(([lo, la]) => Math.hypot((la - n[0][1]) * 111200, (lo - n[0][0]) * 84700) * 1.2); return json(r, { code: "Ok", distances: [d], durations: [d.map((x) => x / 10)] }); }
    if (h === "nominatim.openstreetmap.org") return json(r, u.includes("/reverse") ? { address: { road: "Calle Mayor", house_number: "1", city: "Madrid" } } : /nada/.test(u) ? [] : [{ display_name: "Puerta del Sol, Madrid, España", lat: SOL.lat, lon: SOL.lon }]);
    if (h === "photon.komoot.io") return json(r, { features: /nada/.test(u) ? [] : [{ properties: { countrycode: "ES", name: "Puerta del Sol", city: "Madrid" }, geometry: { coordinates: [SOL.lon, SOL.lat] } }] });
    if (/ipwho|geojs|ipapi/.test(h)) return json(r, { latitude: 40.42, longitude: -3.7, city: "Madrid" });
    if (/jsdelivr|unpkg/.test(h) && !red.sinCDN) return r.continue();
    if (red.supabase && h.endsWith(".supabase.co")) return red.supabase(r);
    return r.abort();
  });
  return ctx;
}
export function vigilar(p) {
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|WebGL|net::/.test(m.text())) errores.push(m.text()); });
  return errores;
}
export const guardado = (ctx, v) => ctx.addInitScript((o) => { if (window !== top) return; if (sessionStorage.getItem("listo")) return; sessionStorage.setItem("listo", "1"); for (const [k, x] of Object.entries(o)) localStorage.setItem("gr_" + k, JSON.stringify(x)); }, v);
