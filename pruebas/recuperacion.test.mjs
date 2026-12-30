// Fallos encontrados en la última auditoría, en Chrome. Cada prueba fallaba antes de corregirlo.
//   · avisos: si el navegador cancela o cambia la suscripción, hay que volver a registrarla, pero nunca contra la voluntad de la persona
//   · mapa: el globo de la gasolinera elegida no desaparece porque lleguen las distancias por carretera
//   · datos guardados: uno dañado o de otra versión no deja las páginas sin funcionar
//   · ubicación: lo que la persona escribe después manda sobre una posición que llega tarde
// El servidor de cuentas y el servicio de avisos del navegador son SIMULADOS. Los de verdad se prueban en con-internet/push.test.mjs.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import webpush from "web-push";
import { servir, abrirChrome, contexto, vigilar, guardado, SOL, reenviarA } from "./ayuda/web.mjs";
import { crearBase } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";

const VAPID = webpush.generateVAPIDKeys().publicKey, OTRA = webpush.generateVAPIDKeys().publicKey, CLAVE = "clave-de-prueba-1", ZONA = { prefUbicacion: "no", ultimoOrigen: { ...SOL, nombre: "Sol" }, radio: 10, combustible: "g95" };
let s, nav, base, sb, n = 0;
before(async () => {
  [s, nav, base] = await Promise.all([servir({ "js/config.js": `window.LITROGO_CONFIG = { SUPABASE_URL: "https://prueba.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_clave_inventada_para_pruebas", VAPID_PUBLIC_KEY: "${VAPID}" };` }), abrirChrome(), crearBase()]); sb = await crearServidor(base);
}, { timeout: 60000 });
after(async () => { await nav?.close(); s?.cerrar(); sb?.cerrar(); });

/** El navegador y su servicio de avisos, de mentira: la suscripción está en localStorage, y "window.navegador" la cancela o la cambia. */
const avisosFalsos = ({ clave }) => {
  if (window !== top) return;
  const K = "falsa_suscripcion", leer = () => JSON.parse(localStorage.getItem(K)), poner = (x) => (x ? localStorage.setItem(K, JSON.stringify(x)) : localStorage.removeItem(K));
  const bytes = (b) => Uint8Array.from(atob(b.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const nueva = (k) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/" + crypto.randomUUID(), k, keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } });
  const objeto = (x) => x && { endpoint: x.endpoint, options: { applicationServerKey: bytes(x.k).buffer }, toJSON: () => ({ endpoint: x.endpoint, keys: x.keys }), unsubscribe: async () => { poner(null); return true; } };
  window.navegador = { altas: 0, demora: 0, caduca: () => poner(null), cambia: () => poner(nueva(clave)), otraClave: (k) => poner(nueva(k)), endpoint: () => leer()?.endpoint || null };
  const reg = { scope: location.origin + "/", pushManager: { getSubscription: async () => objeto(leer()), subscribe: async () => { window.navegador.altas++; if (window.navegador.demora) await new Promise((ok) => setTimeout(ok, window.navegador.demora)); poner(nueva(clave)); return objeto(leer()); } } };
  Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve(reg), getRegistration: async () => reg, register: async () => reg, addEventListener() {} } });
  Object.defineProperty(Notification, "permission", { get: () => localStorage.getItem("falso_permiso") || "granted" });
};
async function conAvisos(t) {
  const correo = `u${++n}@ejemplo.test`, id = await base.usuario(correo); sb.claves.set(correo, { id, contrasena: CLAVE });
  const ctx = await contexto(nav, { supabase: reenviarA(sb) }); t.after(() => ctx.close()); await guardado(ctx, ZONA); await ctx.addInitScript(avisosFalsos, { clave: VAPID });
  const p = await ctx.newPage(); p.errores = vigilar(p); await p.goto(s.url + "alertas.html"); await p.evaluate(([correo, contrasena]) => GR.nube.entrar({ correo, contrasena }), [correo, CLAVE]); await p.evaluate(() => GR.nube.sincronizar());
  const m = { p, id, ctx, correo };
  m.subs = async () => (await base.admin("select endpoint from suscripciones_push where usuario_id = $1 order by 1", [id])).rows.map((x) => x.endpoint);
  m.hay = () => p.evaluate(() => window.navegador.endpoint());
  m.renovar = () => p.evaluate(() => GR.nube.push.renovar()); return m;
}

describe("avisos: renovar la suscripción", { concurrency: 3 }, () => {
  it("si el navegador la cancela, al abrir la web se vuelve a registrar sola", async (t) => {
    const m = await conAvisos(t); await m.p.evaluate(() => GR.nube.push.activar()); const vieja = await m.hay(); assert.deepEqual(await m.subs(), [vieja]);
    await base.admin("delete from suscripciones_push where usuario_id = $1", [m.id]); await m.p.evaluate(() => navegador.caduca()); // el servicio de avisos dio un 410 y el servidor la borró
    await m.p.reload(); await m.p.waitForFunction(() => navegador.endpoint()); for (let i = 0; i < 40 && !(await m.subs()).length; i++) await new Promise((ok) => setTimeout(ok, 100));
    const nueva = await m.hay(); assert.notEqual(nueva, vieja); assert.deepEqual(await m.subs(), [nueva]); await m.p.waitForFunction(() => document.querySelector("#push-activar")?.textContent === "Desactivar"); assert.deepEqual(m.p.errores, []);
  });
  it("si el navegador la cambia por otra, o es de otra clave, no se espera al día siguiente", async (t) => {
    const m = await conAvisos(t); await m.p.evaluate(() => GR.nube.push.activar()); await m.p.evaluate(() => navegador.cambia()); await m.renovar(); assert.ok((await m.subs()).includes(await m.hay()));
    await m.p.evaluate((k) => navegador.otraClave(k), OTRA); const mala = await m.hay(); await m.renovar(); assert.notEqual(await m.hay(), mala, "con otra clave no recibiría nada"); assert.ok((await m.subs()).includes(await m.hay()));
    const antes = await m.p.evaluate(() => navegador.altas); await m.renovar(); assert.equal(await m.p.evaluate(() => navegador.altas), antes, "si no ha cambiado nada, no se repite");
  });
  it("nunca vuelve sola si la persona no los había activado, los ha desactivado, ha salido o es otra", async (t) => {
    const m = await conAvisos(t); await m.renovar(); assert.equal(await m.hay(), null, "no los había activado");
    await m.p.evaluate(() => GR.nube.push.activar()); await m.p.evaluate(() => GR.nube.push.desactivar()); assert.deepEqual(await m.subs(), []); await m.renovar(); assert.equal(await m.hay(), null, "los ha desactivado");
    await m.p.evaluate(() => GR.nube.push.activar()); await m.p.evaluate(() => { navegador.caduca(); GR.guardar("nubePush", { ...GR.leer("nubePush", {}), u: "00000000-0000-4000-8000-000000000000" }); }); await m.renovar(); assert.equal(await m.hay(), null, "los había activado otra persona");
    await m.p.evaluate(() => GR.nube.push.activar()); await m.p.evaluate(() => { navegador.caduca(); localStorage.setItem("falso_permiso", "denied"); }); await m.renovar(); assert.equal(await m.hay(), null, "ha quitado el permiso");
    await m.p.evaluate(() => localStorage.removeItem("falso_permiso")); await m.p.evaluate(() => GR.nube.salir()); await m.renovar(); assert.equal(await m.hay(), null, "ha salido");
  });
  it("desactivarlos mientras se están renovando gana siempre", async (t) => {
    const m = await conAvisos(t); await m.p.evaluate(() => GR.nube.push.activar()); await base.admin("delete from suscripciones_push where usuario_id = $1", [m.id]);
    await m.p.evaluate(async () => { navegador.caduca(); navegador.demora = 600; const r = GR.nube.push.renovar(); await new Promise((ok) => setTimeout(ok, 200)); await GR.nube.push.desactivar(); await r.catch(() => {}); });
    assert.equal(await m.hay(), null); assert.deepEqual(await m.subs(), []); assert.equal(await m.p.evaluate(() => GR.leer("nubePush", null)), null);
  });
});

describe("mapa: el globo de la gasolinera elegida", { concurrency: 2 }, () => {
  // "espera": cuánto después de pulsar la tarjeta llegan las rutas. El globo se abre a los 650 ms
  for (const [cuando, espera] of [["antes de abrirse", 300], ["ya abierto", 1500]]) it(`si las rutas llegan ${cuando}, sigue en pantalla`, async (t) => {
    const ctx = await contexto(nav, {}); t.after(() => ctx.close()); await guardado(ctx, ZONA); const p = await ctx.newPage(); p.errores = vigilar(p); let soltar; const llegan = new Promise((ok) => (soltar = ok));
    await ctx.route(/router\.project-osrm\.org/, async (r) => { await llegan; await r.fallback(); });
    await p.goto(s.url + "buscador.html"); await p.locator(".marcador").first().waitFor(); await p.locator(".tarjeta .dir").first().click(); await p.waitForTimeout(espera); if (espera > 650) assert.equal(await p.locator(".pop").count(), 1);
    soltar(); await p.waitForFunction(() => /reales por carretera/.test(document.querySelector("#rutas-estado").textContent)); await p.waitForTimeout(1000); assert.equal(await p.locator(".pop").count(), 1); assert.match(await p.innerText(".pop"), /min en coche/, "y con la distancia nueva"); assert.deepEqual(p.errores, []);
  });
});

describe("datos guardados en el navegador, dañados", { concurrency: 4 }, () => {
  const CLAVES = ["perfil", "vehiculos", "repostajes", "favoritos", "alertas", "opiniones", "historial", "comparar", "recientes", "ultimoOrigen", "ultimaBusqueda", "ultimaPosicion", "posicionIP", "radio", "combustible", "tema", "histSel", "calc", "nombre", "orden", "capaMapa"];
  const PAGINAS = ["index", "comparador", "ahorro", "estadisticas", "repostajes", "favoritos", "alertas", "cuenta", "opiniones"];
  for (const v of [null, "x", 7, [], {}, [null], [{}], { a: null }]) it(`todos valen ${JSON.stringify(v)}: se abren todas las páginas sin errores`, async (t) => {
    const ctx = await contexto(nav, {}); t.after(() => ctx.close()); await guardado(ctx, { ...Object.fromEntries(CLAVES.map((k) => [k, v])), prefUbicacion: "no" });
    for (const x of PAGINAS) { const p = await ctx.newPage(); p.errores = vigilar(p); await p.goto(s.url + x + ".html"); await p.waitForTimeout(300); assert.deepEqual(p.errores, [], x); await p.close(); }
  });
  it("un elemento dañado en una lista no se lleva por delante a los buenos, y el mapa se abre igual", async (t) => {
    const ctx = await contexto(nav, {}); t.after(() => ctx.close()); const bueno = { id: "abc", fecha: Date.now(), litros: 40, importe: 60, precio: 1.5, combustible: "g95" };
    await guardado(ctx, { ...ZONA, radio: "x", repostajes: [null, bueno, {}], opiniones: { 1: [{ nota: 5, fecha: 1 }], 2: null }, ultimaPosicion: { lat: "x" } }); const p = await ctx.newPage(); p.errores = vigilar(p); await p.goto(s.url + "buscador.html"); await p.locator(".marcador").first().waitFor();
    assert.deepEqual(await p.evaluate(() => [GR.repostajes.todos().map((r) => r.id), Object.keys(GR.opiniones.todas()), GR.leer("radio", 10)]), [["abc"], ["1"], 10]); assert.deepEqual(p.errores, []);
  });
});

/** Una ubicación que tarda y se puede soltar cuando interese. */
const ubicacionLenta = () => { const l = []; navigator.geolocation.getCurrentPosition = (ok) => l.push(ok); navigator.geolocation.watchPosition = (ok) => { l.push(ok); return 7; }; navigator.geolocation.clearWatch = () => {}; window.llegaUbicacion = (lat, lon) => l.splice(0).forEach((ok) => ok({ coords: { latitude: lat, longitude: lon, accuracy: 20 } })); };
const abrir = async (t, ruta) => { const ctx = await contexto(nav, {}); t.after(() => ctx.close()); await guardado(ctx, { ...ZONA, ultimoOrigen: undefined }); await ctx.addInitScript(ubicacionLenta); const p = await ctx.newPage(); p.errores = vigilar(p); await p.goto(s.url + ruta); return p; };
const origen = (p) => p.evaluate(() => GR.leer("ultimoOrigen", null)?.nombre);
describe("ubicación que llega tarde", { concurrency: 3 }, () => {
  it("buscador: la dirección escrita mientras tanto no se pierde, y el botón vuelve a funcionar", async (t) => {
    const p = await abrir(t, "buscador.html"); await p.click("#btn-ubicacion"); await p.waitForFunction(() => document.querySelector("#btn-ubicacion").disabled);
    await p.fill("#direccion", "Puerta del Sol"); await p.click('#form-buscar button[type="submit"]'); await p.locator(".tarjeta").first().waitFor(); const antes = await origen(p); assert.match(antes, /Puerta del Sol/);
    assert.equal(await p.locator("#btn-ubicacion").isDisabled(), false, "el botón se quedaba bloqueado"); await p.evaluate(() => llegaUbicacion(41.38, 2.17)); await p.waitForTimeout(600);
    assert.equal(await origen(p), antes); assert.equal(await p.inputValue("#direccion"), "Puerta del Sol"); assert.deepEqual(p.errores, []);
  });
  it("comparador: lo mismo", async (t) => {
    const p = await abrir(t, "comparador.html"); await p.click("#cerca-ubic"); await p.fill("#cerca-texto", "Puerta del Sol"); await p.press("#cerca-texto", "Enter"); await p.locator(".cerca-tarjeta").first().waitFor(); const antes = await origen(p); assert.match(antes, /Puerta del Sol/);
    await p.evaluate(() => llegaUbicacion(41.38, 2.17)); await p.waitForTimeout(600); assert.equal(await origen(p), antes); assert.deepEqual(p.errores, []);
  });
  it("radar parado enseguida: la pantalla no se queda encendida", async (t) => {
    const p = await abrir(t, "buscador.html"); await p.evaluate(() => { window.sueltos = 0; Object.defineProperty(navigator, "wakeLock", { value: { request: () => new Promise((ok) => setTimeout(() => ok({ release: async () => { window.sueltos++; } }), 300)) } }); });
    await p.evaluate(() => { document.querySelector("#btn-radar").click(); document.querySelector("#btn-radar").click(); }); await p.waitForTimeout(700); assert.equal(await p.evaluate(() => sueltos), 1); assert.equal(await p.getAttribute("#btn-radar", "aria-pressed"), "false");
  });
});
