// La web entera en Chrome real: los 10 apartados, errores, recuperación, móvil, teclado y sin conexión.
import { describe, it as test, before, after } from "node:test";
import assert from "node:assert/strict";
import { servir, abrirChrome, contexto, vigilar, guardado, SOL, eess, LISTA, ahora, madrid } from "./ayuda/web.mjs";

/** Hace como si los precios guardados llevaran "h" horas en el navegador. */
const envejecer = (p, h) => p.evaluate((h) => new Promise((ok) => { const r = indexedDB.open("gasoradar"); r.onsuccess = () => { const st = r.result.transaction("datos", "readwrite").objectStore("datos"); st.getAllKeys().onsuccess = (e) => { e.target.result.filter((k) => /^v2_/.test(k)).forEach((k) => { st.get(k).onsuccess = (x) => { const b = x.target.result; b.guardado -= h * 3600000; b.instante -= h * 3600000; st.put(b, k); }; }); st.transaction.oncomplete = ok; }; }; }), h);

describe("web", { concurrency: 4 }, () => {
let s, nav;
before(async () => { [s, nav] = await Promise.all([servir(), abrirChrome()]); });
after(async () => { await nav?.close(); s?.cerrar(); });
const ORIGEN = { ...SOL, nombre: "Puerta del Sol, Madrid", exacto: true };
const CON_ZONA = { prefUbicacion: "no", ultimoOrigen: ORIGEN, radio: 10, combustible: "g95" };
async function abrir(pagina, { red = {}, datos = CON_ZONA, ...op } = {}) {
  const ctx = await contexto(nav, red, op); if (datos) await guardado(ctx, datos);
  const p = await ctx.newPage(), errores = vigilar(p); await p.goto(s.url + pagina);
  return { ctx, p, errores, red, fin: async () => { assert.deepEqual(errores, [], "errores en consola"); await ctx.close(); } };
}
const espera = (p, sel, txt) => p.locator(sel).filter({ hasText: txt }).first().waitFor();

const PAGINAS = ["index", "buscador", "comparador", "ahorro", "estadisticas", "repostajes", "favoritos", "alertas", "cuenta", "opiniones", "privacidad"];
for (const [nombre, vista] of [["móvil 360", { width: 360, height: 740 }], ["tableta 820", { width: 820, height: 1100 }], ["ordenador 1440", { width: 1440, height: 900 }]])
  test(`${nombre}: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro`, async () => {
    const ctx = await contexto(nav, {}, { viewport: vista, colorScheme: vista.width === 820 ? "dark" : "light" }); await guardado(ctx, CON_ZONA);
    await Promise.all(PAGINAS.map(async (n) => {
      const p = await ctx.newPage(), e = vigilar(p); await p.goto(s.url + n + ".html"); await p.waitForTimeout(1200);
      assert.deepEqual(e, [], n); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, true, n + " se desborda");
      assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), vista.width === 820 ? "oscuro" : "claro");
      const sinNombre = await p.evaluate(() => [...document.querySelectorAll("button, a[href], input, select, textarea")].filter((x) => x.offsetParent && !(x.textContent?.trim() || x.getAttribute("aria-label") || x.title || x.labels?.length || x.querySelector?.("img[alt]:not([alt=''])"))).map((x) => x.outerHTML.slice(0, 120)));
      assert.deepEqual(sinNombre, [], n + ": controles sin nombre accesible");
      const [saltos, sinFoco] = await p.evaluate(() => { const v = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((x) => x.offsetParent), niv = (x) => +x.tagName[1];
        return [v.filter((x, i) => niv(x) > (i ? niv(v[i - 1]) : 0) + 1).map((x) => x.outerHTML.slice(0, 100)), [...document.querySelectorAll(".tabla-scroll, .tabla-datos")].filter((x) => x.scrollWidth > x.clientWidth && x.tabIndex < 0).map((x) => x.className)]; });
      assert.deepEqual(saltos, [], n + ": títulos que se saltan un nivel"); assert.deepEqual(sinFoco, [], n + ": tablas que no se pueden mover con el teclado"); await p.close();
    })); await ctx.close();
  });

test("buscador: orden por precio, cercanía y coste real; filtros; mapa con precios; sin XSS", async () => {
  const { p, fin } = await abrir("buscador.html?q=sol", { red: {} });
  await espera(p, "#rutas-estado", "reales por carretera");
  const primera = () => p.locator("#lista .tarjeta .marca").first().innerText();
  assert.match(await primera(), /PLENERGY/);
  await p.click('[data-orden="distancia"]'); assert.match(await primera(), /BP/);
  await p.click('[data-orden="real"]'); assert.match(await primera(), /BALLENOIL/);
  assert.match(await p.innerText("#st-barata"), /1,440/);
  await p.waitForSelector(".marcador"); assert.ok(await p.locator(".marcador").count() > 40);
  await p.selectOption("#f-marca", "CEPSA"); assert.equal(await p.locator(".tarjeta").count(), 1); assert.equal(await p.locator(".marcador").count(), 1);
  await p.check("#f-abiertas"); await p.selectOption("#f-marca", "SHELL"); await espera(p, "#lista", "Ninguna coincide"); await p.click("#quitar-filtros"); assert.ok(await p.locator(".tarjeta").count() >= 40);
  await p.click("#ver-mas"); assert.ok(await p.locator(".tarjeta").count() > 40);
  assert.equal(await p.evaluate(() => window.XSS), undefined);
  assert.ok(!(await p.evaluate(() => location.search)), "la dirección no queda en la URL");
  await p.click('.chip[data-c="diesel"]'); await espera(p, "#cuenta", "Diésel"); assert.match(await p.locator(".tarjeta .precio").first().innerText(), /1,400/);
  await p.locator("[data-fav]").first().click(); assert.equal(await p.evaluate(() => GR.favoritos.todos().length), 1);
  await p.locator("[data-comp]").first().click(); assert.equal(await p.evaluate(() => GR.comparar.todas().length), 1);
  await p.locator(".tarjeta .dir").first().click(); await p.waitForSelector(".pop"); await fin();
});
test("buscador: solo descarga las provincias necesarias, una vez cada una", async () => {
  const { p, red, fin } = await abrir("buscador.html?q=sol"); await espera(p, "#cuenta", "gasolineras");
  const m = red.peticiones.filter((u) => /serviciosmin/.test(u)); assert.ok(m.length && m.every((u) => u.includes("FiltroProvincia"))); assert.equal(new Set(m).size, m.length); await fin();
});
test("buscador: dirección inexistente, sugerencias con teclado y fuera de España", async () => {
  const { p, fin } = await abrir("buscador.html", { datos: { prefUbicacion: "no" } });
  await p.fill("#direccion", "nada"); await p.press("#direccion", "Enter"); await espera(p, ".toast", "no encontrada");
  await p.fill("#direccion", "Puerta"); await p.waitForSelector("#sugerencias button"); await p.press("#direccion", "ArrowDown"); await p.keyboard.press("Enter"); await espera(p, "#cuenta", "gasolineras");
  await p.evaluate(() => localStorage.setItem("gr_ultimoOrigen", JSON.stringify({ lat: 48.85, lon: 2.35, nombre: "París" }))); await p.reload(); await espera(p, "#lista", "fuera de España"); await fin();
});
test("caída del Ministerio: lo dice, se recupera y nunca da por actuales precios viejos", async () => {
  const { p, red, ctx } = await abrir("buscador.html?q=sol", { red: { ministerio: false } });
  await espera(p, "#lista", "No se pudieron descargar"); red.ministerio = true; await p.click("#reintentar"); await espera(p, "#cuenta", "gasolineras");
  await envejecer(p, 30);
  red.ministerio = false; await p.goto(s.url + "buscador.html"); await espera(p, "#aviso-datos", "no son de ahora"); assert.match(await p.innerText("#aviso-datos"), /30 horas/);
  red.ministerio = true; await p.reload(); await espera(p, "#cuenta", "gasolineras"); await p.waitForTimeout(300); assert.equal(await p.locator("#aviso-datos").count(), 0); await ctx.close();
});
test("respuesta incompleta del Ministerio: no se usa", async () => {
  const { p, ctx } = await abrir("buscador.html?q=sol", { red: { resultado: "ERROR" } }); await espera(p, "#lista", "No se pudieron descargar"); await ctx.close();
});
test("sin rutas ni mapa vectorial: línea recta y la lista funciona", async () => {
  const { p, ctx } = await abrir("buscador.html?q=sol", { red: { rutas: false, sinCDN: true } }); await espera(p, "#rutas-estado", "línea recta"); assert.ok(await p.locator(".tarjeta").count() >= 40); await p.waitForSelector("#mapa-google", { state: "attached" }); await ctx.close();
});
test("ubicación permitida, bloqueada y rechazada", async () => {
  const a = await abrir("buscador.html", { datos: null, geolocation: { latitude: SOL.lat, longitude: SOL.lon, accuracy: 20 }, permissions: ["geolocation"] });
  await a.p.waitForSelector("#modal-ubicacion:not(.oculto)"); assert.equal(await a.p.evaluate(() => document.activeElement.id), "modal-si");
  await a.p.click("#modal-si"); await espera(a.p, "#origen-txt", "Calle Mayor 1"); await espera(a.p, "#cuenta", "gasolineras"); await a.fin();
  const b = await abrir("buscador.html", { datos: null }); await b.p.evaluate(() => { navigator.permissions.query = async () => ({ state: "denied" }); });
  await b.p.click("#modal-si"); await espera(b.p, ".toast", "Ubicación bloqueada"); await espera(b.p, "#origen-txt", "aproximada"); await b.fin();
  const c = await abrir("buscador.html", { datos: null }); await c.p.keyboard.press("Escape"); assert.equal(await c.p.locator("#modal-ubicacion.oculto").count(), 1); assert.equal(c.red.peticiones.filter((u) => /ipwho|ipapi|geojs/.test(u)).length, 0); await c.fin();
});
test("radar: sigue el movimiento y se para", async () => {
  const { ctx, p, fin } = await abrir("buscador.html", { geolocation: { latitude: SOL.lat, longitude: SOL.lon, accuracy: 15 }, permissions: ["geolocation"] });
  await p.click("#btn-radar"); await espera(p, "#radar-info", "La que menos te cuesta"); await p.waitForTimeout(15200);
  await ctx.setGeolocation({ latitude: SOL.lat + 0.08, longitude: SOL.lon, accuracy: 15 }); await espera(p, "#radar-info", "PLENERGY");
  await p.click("#btn-radar"); assert.equal(await p.getAttribute("#btn-radar", "aria-pressed"), "false"); await fin();
});
test("comparador: 4 como máximo, coste con y sin viaje, y vaciar", async () => {
  const { p, fin } = await abrir("comparador.html"); await p.waitForSelector(".cerca-tarjeta");
  for (let i = 0; i < 5; i++) await p.locator(".cerca-tarjeta").nth(i).click(); assert.equal(await p.innerText("#cmp-cuenta"), "4 de 4");
  await espera(p, "#cmp-tabla", "Coste real, con el viaje"); await p.fill("#cmp-litros", "10"); await espera(p, "#cmp-tabla", "Llenar 10 L"); await p.click("#cmp-vaciar"); await espera(p, "#cmp-tabla", "Elige hasta 4"); await fin();
});
test("calculadora: elige la de menor coste real y las cuentas cuadran", async () => {
  const { p, fin } = await abrir("ahorro.html"); await espera(p, "#c-barata-info", "BALLENOIL"); await p.waitForFunction(() => /min/.test(document.querySelector("#c-barata-info").innerText));
  for (const [id, v] of [["c-habitual", "1.6"], ["c-barata", "1.5"], ["c-litros", "50"], ["c-veces", "2"], ["c-desvio", "10"], ["c-consumo", "6"]]) await p.fill("#" + id, v);
  assert.match(await p.innerText("#r-anual"), /98,40/); await p.fill("#c-barata", "0"); assert.doesNotMatch(await p.innerText(".resultado-ahorro"), /NaN|Infinity/); await fin();
});
test("historial: evolución, tendencia con fuente, y marcas de España solo al pedirlas", async () => {
  const muchas = [...LISTA(), ...Array.from({ length: 9000 }, (_, i) => eess(20000 + i, i % 2 ? "REPSOL" : "GALP", 60, 1.5 + (i % 2) / 10))];
  const { p, red, fin } = await abrir("estadisticas.html", { red: {}, datos: { ...CON_ZONA, histSel: "3" } }); await espera(p, "#h-tendencia", "Está bajando");
  assert.match(await p.innerText("#h-tendencia"), /orientativo a partir de 14 precios oficiales/); assert.equal(await p.innerText("#h-hoy-t"), "PRECIO HOY"); assert.match(await p.innerText("#h-hoy"), /1,450/);
  assert.ok(!red.peticiones.some((u) => /EstacionesTerrestres\/$/.test(u))); red.lista = muchas; await p.click("#m-cargar"); await espera(p, "#marcas-lista", "Media de España"); await fin();
});
test("favoritos: precio de ahora, cerradas y Ministerio caído", async () => {
  const f = (id, r) => ({ id, rotulo: r, direccion: "Calle", municipio: "Madrid", idMunicipio: "4354", ...SOL, precios: { g95: 1.7 }, añadido: Date.now() });
  const datos = { ...CON_ZONA, favoritos: [f("3", "BALLENOIL"), f("999", "CERRADA")] };
  const a = await abrir("favoritos.html", { datos }); await espera(a.p, "#lista-favoritos", "puede haber cerrado"); assert.match(await a.p.innerText("#lista-favoritos"), /1,450/); assert.doesNotMatch(await a.p.innerText("#lista-favoritos"), /1,700/);
  await a.p.locator("[data-quitar]").first().click(); assert.equal(await a.p.locator("[data-quitar]").count(), 1); await a.fin();
  const b = await abrir("favoritos.html", { datos, red: { ministerio: false } }); await espera(b.p, "#lista-favoritos", "cuando la guardaste"); await b.ctx.close();
});
test("alertas: objetivo, cualquier bajada, aviso único y borrar", async () => {
  const { p, red, fin } = await abrir("alertas.html"); await espera(p, "#a-ayuda", "1,440"); await p.fill("#a-obj", "1.5"); await p.click("#a-crear"); await espera(p, ".toast", "PLENERGY");
  await p.click("#a-comprobar"); await espera(p, ".toast", "Ninguna alerta nueva"); await p.selectOption("#a-modo", "bajada"); await espera(p, "#a-ayuda", "en cuanto baje"); await p.click("#a-crear");
  assert.equal(await p.evaluate(() => GR.alertas.todas()[0].objetivo), 1.439); red.lista[2] = eess(3, "BALLENOIL", 3, 1.3);
  await p.evaluate(() => GR.borrarCache()); await p.reload(); await espera(p, ".toast", "1,300"); await p.locator("[data-borrar]").first().click(); assert.equal(await p.locator("[data-borrar]").count(), 1); await fin();
});
test("repostajes: validación, media oficial, consumo, CSV y borrar", async () => {
  const { p, fin } = await abrir("repostajes.html"); p.on("dialog", (d) => d.accept()); await p.waitForFunction(() => document.querySelector("#r-precio").value);
  const poner = async (dia, l, km) => { await p.fill("#r-fecha", dia); await p.fill("#r-litros", String(l)); await p.fill("#r-precio", "1.5"); await p.fill("#r-importe", String(l * 1.5)); await p.fill("#r-km", String(km)); await p.click('#form-repostaje button[type="submit"]'); };
  const hace = (d) => new Date(ahora() - d * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }) + "T10:00";
  await poner(hace(10), 9999, 1); await espera(p, ".toast", "entre 0 y 500"); await poner(hace(10), 40, 1000); await espera(p, "#r-resumen", "1 repostaje"); await poner(hace(5), 30, 1500); await espera(p, "#r-resumen", "6 L/100");
  await poner(hace(2), 30, 1200); await espera(p, ".toast", "kilómetros no encajan"); assert.match(await p.innerText("#r-resumen"), /105,00/);
  const [d] = await Promise.all([p.waitForEvent("download"), p.click("#r-csv")]); assert.equal(d.suggestedFilename(), "litrogo-repostajes.csv"); await p.locator("[data-borrar]").first().click(); assert.equal(await p.locator("[data-borrar]").count(), 1); await fin();
});
test("cuenta: vehículos, preferencias, descarga, borrado y servidor caído bien explicado", async () => {
  const { p, ctx } = await abrir("cuenta.html"); p.on("dialog", (d) => d.accept()); await p.waitForSelector("#nube-invitado:not(.oculto)"); await p.fill("#e-correo", "ana@ejemplo.com"); await p.fill("#e-pass", "clave-de-prueba-1"); await p.click('#f-entrar button[type="submit"]'); await espera(p, "#nube-msg", "no responde");
  await p.click(".plegable summary"); await p.fill("#v-marca", "Seat"); await p.fill("#v-modelo", "Ibiza"); await p.fill("#v-consumo", "5"); await p.click("#form-coche button"); await p.click("[data-usar]"); assert.equal(await p.inputValue("#p-marca"), "Seat"); assert.equal(await p.evaluate(() => GR.perfil.leer().consumo), 5);
  await p.fill("#p-deposito", "42"); await p.selectOption("#p-tema", "oscuro"); await p.click('#form-cuenta button[type="submit"]'); assert.equal(await p.evaluate(() => document.documentElement.dataset.tema + GR.vehiculos.principal().deposito), "oscuro42");
  const [d] = await Promise.all([p.waitForEvent("download"), p.click("#p-exportar")]); assert.equal(d.suggestedFilename(), "litrogo-mis-datos.json"); await Promise.all([p.waitForNavigation(), p.click("#p-borrar")]); assert.equal(await p.evaluate(() => localStorage.getItem("gr_perfil")), null); await ctx.close();
});
test("opiniones: ficha con horario; con el servidor caído no se finge que se publica", async () => {
  const { p, ctx } = await abrir("opiniones.html?estacion=3", { datos: { ...CON_ZONA, recientes: [{ id: "3", rotulo: "BALLENOIL", direccion: "C", municipio: "Madrid", ...SOL, precios: {} }] } });
  await espera(p, "#o-ficha", "Abierta ahora"); await espera(p, "#lista-opiniones", "no disponibles"); await p.click('[data-n="4"]'); await p.fill("#o-nombre", "Ana"); await p.fill("#o-texto", "Muy buena gasolinera"); await p.click("#form-opinion button.btn-primario"); await espera(p, ".toast", "Entra para publicar"); assert.equal(await p.inputValue("#o-texto"), "Muy buena gasolinera"); await ctx.close();
});
test("inicio: oportunidad con cifras y fecha; formulario; menú con teclado; enlaces antiguos", async () => {
  const { p, fin } = await abrir("index.html", { viewport: { width: 420, height: 800 } }); await espera(p, "#oportunidad", "Precios oficiales del"); assert.equal(await p.locator(".apartado").count(), 9);
  await p.locator("[data-abrir-menu]").last().click(); assert.equal(await p.locator(".menu-lista li").count(), 10); await p.keyboard.press("Shift+Tab"); assert.ok(await p.evaluate(() => !!document.activeElement.closest("#menu-panel"))); await p.keyboard.press("Escape"); assert.ok(await p.evaluate(() => document.activeElement.matches("[data-abrir-menu]")));
  await p.fill("#inicio-dir", "Sol"); await p.press("#inicio-dir", "Enter"); await p.waitForURL(/buscador/); await espera(p, "#cuenta", "gasolineras");
  await p.goto(s.url + "mapa.html"); await p.waitForURL(/buscador/); await p.goto(s.url + "herramientas.html#alertas"); await p.waitForURL(/alertas/); await fin();
});
test("sin conexión: la web abre con el service worker y conserva la fecha de los precios", async () => {
  const { ctx, p } = await abrir("buscador.html?q=sol", { serviceWorkers: "allow" }); await espera(p, "#cuenta", "gasolineras"); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await espera(p, "#cuenta", "gasolineras");
  const f = await p.innerText("#fecha-datos"); await ctx.setOffline(true); await p.reload(); await espera(p, "#cuenta", "gasolineras"); assert.equal(await p.innerText("#fecha-datos"), f); await ctx.close();
});
test("rendimiento: resultados en menos de 3 s y poco peso propio", async () => {
  const { p, fin } = await abrir("index.html"); const t = Date.now(); await p.goto(s.url + "buscador.html?q=sol"); await p.waitForSelector(".tarjeta"); const ms = Date.now() - t; assert.ok(ms < 3000, ms + " ms");
  const kb = await p.evaluate(() => performance.getEntriesByType("resource").filter((r) => r.name.startsWith(location.origin)).reduce((a, r) => a + r.decodedBodySize, 0) / 1024); assert.ok(kb < 400, kb + " KB"); await fin();
});

test("una provincia vecina caída: se ven las demás y se avisa de que falta", async () => {
  const red = { provinciasCaidas: ["45"] }, { p, ctx } = await abrir("buscador.html", { red, datos: { ...CON_ZONA, radio: 50 } });
  await espera(p, "#aviso-provincias", "una provincia vecina"); assert.ok(await p.locator(".tarjeta").count() > 5);
  red.provinciasCaidas = []; await p.click("#aviso-provincias button"); await p.waitForSelector("#aviso-provincias", { state: "detached" }); await ctx.close();
});
test("el Ministerio se queda colgado: a los 8 s se enseña lo guardado, con aviso", async () => {
  const { p, red, ctx } = await abrir("buscador.html?q=sol"); await espera(p, "#cuenta", "gasolineras"); await p.waitForTimeout(300);
  await envejecer(p, 13); red.colgado = true; const t = Date.now(); await p.goto(s.url + "buscador.html");
  await p.locator("#aviso-datos").filter({ hasText: "No hemos podido conectar" }).waitFor({ timeout: 14000 }); assert.ok(await p.locator(".tarjeta").count() >= 40); assert.ok(Date.now() - t < 13000); await ctx.close();
});
test("el Ministerio contesta con precios viejos, sin fecha válida o del futuro", async () => {
  const a = await abrir("buscador.html?q=sol", { red: { fecha: ahora() - 30 * 3600000 } }); await espera(a.p, "#aviso-datos", "Son los últimos que ha publicado el Ministerio"); await a.ctx.close();
  for (const textoFecha of ["31/02/2026 10:00:00", madrid(ahora() + 2 * 3600000)]) { const b = await abrir("buscador.html?q=sol", { red: { textoFecha } }); await espera(b.p, "#lista", "No se pudieron descargar"); await b.ctx.close(); }
});
test("las de venta restringida se marcan y no cuentan como la más barata", async () => {
  const { p, fin } = await abrir("buscador.html?q=sol", { red: { lista: [...LISTA(), eess(900, "COOPERATIVA", 1, 1.1, { "Tipo Venta": "R" })] } });
  await espera(p, "#rutas-estado", "reales"); assert.match(await p.innerText("#st-barata"), /1,440/); await espera(p, ".tarjeta", "Solo socios o clientes"); await fin();
});
test("sin acceso externo inesperado: solo los servicios declarados", async () => {
  const { p, red, fin } = await abrir("buscador.html?q=sol"); await espera(p, "#rutas-estado", "reales"); await p.waitForTimeout(500);
  const otros = red.fuera.map((u) => new URL(u).hostname).filter((h) => !/^www\.google\.com$|openfreemap\.org$|arcgisonline\.com$|supabase\.co$/.test(h)); assert.deepEqual(otros, []); await fin();
});
test("dirección que no existe en /LitroGo/: la página 404 sale con su aspecto y sus enlaces", async () => {
  const ctx = await contexto(nav), p = await ctx.newPage(); const r = await p.goto(s.url + "carpeta/no-existe"); assert.equal(r.status(), 404);
  assert.ok(await p.evaluate(() => document.styleSheets.length > 0 && [...document.links].every((a) => a.pathname.startsWith("/LitroGo/") || a.origin !== location.origin)));
  await p.locator('a[href="/LitroGo/"], a[href$="index.html"]').first().click(); await p.waitForSelector("#inicio-form"); await ctx.close();
});
test("calculadora sin rutas: el desvío usa la distancia estimada por carretera, no la línea recta", async () => {
  const { p, fin } = await abrir("ahorro.html", { red: { rutas: false } }); await espera(p, "#c-barata-info", "BALLENOIL"); assert.ok(Math.abs(Number(await p.inputValue("#c-desvio")) - 7.8) <= 0.1, await p.inputValue("#c-desvio")); await fin();
});
test("después de publicar una versión nueva, la siguiente visita ya la usa entera", async () => {
  const cambios = {}, sv = await servir(cambios), ctx = await contexto(nav, {}, { serviceWorkers: "allow" }); await guardado(ctx, CON_ZONA); const p = await ctx.newPage();
  await p.goto(sv.url + "privacidad.html"); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller);
  cambios["js/config.js"] = "window.VERSION_NUEVA = 1; window.LITROGO_CONFIG = {};"; await p.reload(); assert.equal(await p.evaluate(() => window.VERSION_NUEVA), 1); await ctx.close(); sv.cerrar();
});
test("sin conexión: se abre también una página que nunca se había visitado", async () => {
  const { ctx, p } = await abrir("index.html", { serviceWorkers: "allow" }); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(async (n) => { for (const k of await caches.keys()) if ((await (await caches.open(k)).keys()).length >= n) return true; }, 20); await ctx.setOffline(true);
  for (const [n, t] of [["favoritos", /Favoritos/], ["cuenta", /Mi cuenta/], ["alertas", /Alertas/], ["privacidad", /privacidad/]]) { await p.goto(s.url + n + ".html"); assert.match(await p.title(), t, n); } await ctx.close();
});
test("un doble clic no crea dos alertas iguales, y otra distinta sí se puede", async () => {
  const { p, fin } = await abrir("alertas.html"), n = () => p.evaluate(() => GR.alertas.todas().length); await espera(p, "#a-ayuda", "1,440"); await p.fill("#a-obj", "1.2"); await p.dblclick("#a-crear"); await espera(p, ".toast", "Ya tienes esa alerta"); assert.equal(await n(), 1);
  await p.fill("#a-obj", "1.3"); await p.click("#a-crear"); assert.equal(await n(), 2); await fin();
});
test("opiniones: se piden una sola vez, no cada vez que se refresca la página", async () => {
  const { p, red, ctx } = await abrir("opiniones.html?estacion=3", { red: { demora: 1200, supabase: (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "[]" }) } });
  await espera(p, "#lista-opiniones", "Todavía no hay opiniones"); await p.waitForTimeout(2500); const q = red.peticiones.filter((u) => /opiniones_de/.test(u)); assert.equal(q.length, 1); await ctx.close();
});
test("el campo de dirección marca el foco", async () => {
  const { p, fin } = await abrir("buscador.html"); await p.focus("#direccion"); assert.notEqual(await p.evaluate(() => getComputedStyle(document.querySelector(".campo-dir")).boxShadow), "none"); await fin();
});
});
