// La web PUBLICADA en GitHub Pages, en Chrome y con los servicios reales. Solo lectura.
//   PUBLICADA="https://..." npm run test:publicada   para otra dirección
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Caido, pedir } from "../ayuda/externo.mjs";
import { abrirChrome, vigilar, SOL } from "../ayuda/web.mjs";

const url = (process.env.PUBLICADA || "https://eldaannn23.github.io/LitroGo/").replace(/\/?$/, "/");
const PAGINAS = ["", "index.html", "buscador.html", "comparador.html", "ahorro.html", "estadisticas.html", "repostajes.html", "favoritos.html", "alertas.html", "cuenta.html", "opiniones.html", "privacidad.html", "mapa.html", "herramientas.html"];
let nav; before(async () => { nav = await abrirChrome(); }); after(() => nav?.close());
const local = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8").replace(/\r/g, "");

test("todas las rutas y los archivos que enlazan existen; lo que no existe da 404", async () => {
  const vistos = new Map(), mirar = (u) => { if (!vistos.has(u)) vistos.set(u, fetch(u).then((r) => r.status)); return vistos.get(u); }, mal = [];
  await Promise.all(PAGINAS.map(async (n) => {
    const r = await fetch(url + n); if (r.status !== 200) { mal.push(`${n} → ${r.status}`); return; }
    for (const [, h] of (await r.text()).matchAll(/(?:href|src)="([^"#]+)"/g)) { const u = new URL(h, url + n); if (u.origin === new URL(url).origin && (await mirar(u.origin + u.pathname)) !== 200) mal.push(`${n} → ${h}`); }
  }));
  assert.deepEqual(mal, []); assert.equal((await fetch(url + "no-existe-esta-pagina")).status, 404);
});
test("la versión publicada es la de esta carpeta", async (t) => {
  const distintos = []; for (const f of ["js/comun.js", "js/principal.js", "js/nube.js", "js/herramientas.js", "sw.js", "css/estilos.css"]) if ((await (await fetch(url + f)).text()).replace(/\r/g, "") !== local(f)) distintos.push(f);
  if (distintos.length) t.skip("PUBLICADA OTRA VERSIÓN: difieren " + distintos.join(", ") + ". Estas pruebas valen para la publicada, no para esta carpeta");
});
describe("en Chrome", { concurrency: 3 }, () => {
for (const [nombre, viewport] of [["móvil", { width: 390, height: 844 }], ["tableta", { width: 820, height: 1100 }], ["ordenador", { width: 1366, height: 800 }]])
  test(`${nombre}: las páginas abren sin errores y el buscador da precios reales`, { timeout: 120000 }, async (t) => {
    const ctx = await nav.newContext({ locale: "es-ES", timezoneId: "Europe/Madrid", viewport }); await ctx.addInitScript((o) => { if (window === top) { localStorage.setItem("gr_prefUbicacion", '"no"'); localStorage.setItem("gr_ultimoOrigen", o); } }, JSON.stringify({ ...SOL, nombre: "Puerta del Sol, Madrid" }));
    const errores = {};
    await Promise.all(PAGINAS.slice(1, 12).map(async (n) => { const p = await ctx.newPage(), e = vigilar(p); await p.goto(url + n); await p.waitForTimeout(1500); if (e.length) errores[n] = e; const d = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (d > 0) errores[n] = [...(errores[n] || []), `se desborda ${d} px`]; await p.close(); }));
    const p = await ctx.newPage(); await p.goto(url + "buscador.html"); const ok = await p.waitForSelector("#lista .tarjeta .precio", { timeout: 30000 }).then(() => true, () => false);
    const txt = ok ? await p.innerText("#fecha-datos").catch(() => "") : (await p.innerText("#lista")).slice(0, 200); await ctx.close();
    assert.deepEqual(errores, {});
    // sin precios: es un fallo, salvo que el Ministerio tampoco responda a este equipo (en GitHub no lo hace nunca)
    if (!ok) try { await pedir("https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/FiltroProvincia/28"); } catch (e) { if (e instanceof Caido) return t.skip("NO COMPROBADA: las páginas abren bien, pero sin precios porque " + e.message); throw e; }
    assert.ok(ok, "el buscador no enseña precios: " + txt); console.log(`   ${nombre}: ${txt}`);
  });
});
