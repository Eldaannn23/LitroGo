// Dos dispositivos reales (dos Chrome con datos separados) y dos cuentas, con la librería
// oficial de Supabase, contra la base de pruebas con las mismas políticas RLS que producción.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { servir, abrirChrome, contexto, vigilar, guardado, SOL } from "./ayuda/web.mjs";
import { crearBase, estacion } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";

let s, nav, base, sb;
before(async () => {
  [s, nav, base] = await Promise.all([servir(), abrirChrome(), crearBase()]); sb = await crearServidor(base);
  await base.servidor("select public.importar_precios($1::jsonb, now())", [JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => estacion(i)))]);
}, { timeout: 60000 });
after(async () => { await nav?.close(); s?.cerrar(); sb?.cerrar(); });

const reenviar = async (r) => {
  const q = r.request(), u = new URL(q.url()), h = await q.allHeaders(); for (const k of Object.keys(h)) if (k.startsWith(":") || ["host", "content-length"].includes(k)) delete h[k];
  try { const x = await fetch(sb.url + u.pathname + u.search, { method: q.method(), headers: h, body: q.postData() || undefined }); await r.fulfill({ status: x.status, headers: Object.fromEntries([...x.headers].filter(([k]) => !/content-(length|encoding)|transfer/.test(k))), body: Buffer.from(await x.arrayBuffer()) }); }
  catch { await r.abort(); }
};
const dispositivo = async () => {
  const ctx = await contexto(nav, { supabase: reenviar }); await guardado(ctx, { prefUbicacion: "no", ultimoOrigen: { ...SOL, nombre: "Sol, Madrid" }, combustible: "g95" });
  const p = await ctx.newPage(); p.errores = vigilar(p); p.on("dialog", (d) => d.accept()); await p.goto(s.url + "cuenta.html"); await p.waitForSelector("#nube-invitado:not(.oculto)"); return p;
};
const CLAVE = "clave-de-prueba-1";
const registrar = async (p, nombre, correo) => {
  await p.click('[data-nube-tab="registro"]'); await p.fill("#r-nombre", nombre); await p.fill("#r-correo", correo); await p.fill("#r-pass", CLAVE); await p.fill("#r-pass2", CLAVE); await p.check("#r-acepto"); await p.click('#f-registro button[type="submit"]'); await p.waitForSelector("#nube-conectado:not(.oculto)");
};
const entrar = async (p, correo) => { await p.fill("#e-correo", correo); await p.fill("#e-pass", CLAVE); await p.click('#f-entrar button[type="submit"]'); await p.waitForSelector("#nube-conectado:not(.oculto)"); await sinc(p); };
const sinc = (p) => p.evaluate(async () => { const r = await GR.nube.sincronizar(); return r?.avisos || []; });
const ver = (p) => p.evaluate(() => ({ fav: GR.favoritos.todos().map((f) => f.id).sort(), alertas: GR.alertas.todas().length, rep: GR.repostajes.todos().length, coches: GR.vehiculos.todos().length, nombre: GR.perfil.leer().nombre }));
const fav = (p, id) => p.evaluate((i) => GR.favoritos.alternar({ id: i, rotulo: "MARCA " + i, direccion: "Calle", municipio: "Madrid", idMunicipio: "4354", lat: 40.4, lon: -3.7, precios: { g95: 1.5 } }), id);
const cuantos = async (t) => Number((await base.admin(`select count(*) n from public.${t}`)).rows[0].n);

test("cuenta, sincronización entre dispositivos, sin conexión, aislamiento, opiniones y borrado", { timeout: 90000 }, async (t) => {
  const [a, b, c] = await Promise.all([dispositivo(), dispositivo(), dispositivo()]);
  await t.test("lo guardado sin cuenta sube al registrarse y aparece en el otro dispositivo", async () => {
    await fav(a, "1"); await fav(a, "2");
    await a.evaluate(() => { GR.alertas.anadir({ tipo: "estacion", estacionId: "1", nombre: "MARCA 1", combustible: "g95", objetivo: 1.4 }); GR.repostajes.anadir({ estacionId: "1", rotulo: "MARCA 1", combustible: "g95", fecha: Date.now() - 86400000, litros: 40, precio: 1.5, importe: 60, km: 1000, lleno: true }); });
    await registrar(a, "Ana", "ana@ejemplo.com"); assert.deepEqual(await sinc(a), []);
    await entrar(b, "ana@ejemplo.com"); const v = await ver(b);
    assert.deepEqual([v.fav, v.alertas, v.rep, v.nombre], [["1", "2"], 1, 1, "Ana"]);
  });
  await t.test("repetir la sincronización no duplica nada", async () => { await sinc(a); await sinc(b); await sinc(a); assert.deepEqual([await cuantos("favoritos"), await cuantos("alertas"), await cuantos("repostajes")], [2, 1, 1]); assert.equal((await ver(b)).coches, (await ver(a)).coches); });
  await t.test("quitar en un dispositivo lo quita en el otro, sin resucitar", async () => {
    await fav(a, "1"); await a.evaluate(() => { GR.alertas.quitar(GR.alertas.todas()[0].id); GR.repostajes.quitar(GR.repostajes.todos()[0].id); }); await sinc(a); await sinc(b); await sinc(a);
    for (const p of [a, b]) { const v = await ver(p); assert.deepEqual([v.fav, v.alertas, v.rep], [["2"], 0, 0]); }
  });
  await t.test("con el servidor caído no se pierde nada y se sube al volver", async () => {
    sb.estado.caido = true; await fav(a, "3"); await fav(a, "2"); assert.ok((await sinc(a)).length, "debe avisar"); assert.deepEqual((await ver(a)).fav, ["3"]);
    sb.estado.caido = false; assert.deepEqual(await sinc(a), []); await sinc(b); assert.deepEqual((await ver(b)).fav, ["3"]);
  });
  await t.test("pasado el límite gratuito avisa y conserva lo local", async () => { for (let i = 4; i <= 12; i++) await fav(a, String(i)); const av = await sinc(a); const n = (await ver(a)).fav.length; assert.equal(n, 10); if (await cuantos("favoritos") < 10) assert.ok(av.length, "sin aviso"); });
  await t.test("otra cuenta no ve nada de Ana", async () => {
    await registrar(c, "Beto", "beto@ejemplo.com"); await sinc(c); const v = await ver(c); assert.deepEqual([v.fav, v.alertas, v.rep, v.nombre], [[], 0, 0, "Beto"]);
  });
  await t.test("opinión: Ana publica, Beto la ve y la reporta, Ana la borra", async () => {
    await a.goto(s.url + "opiniones.html?estacion=1"); await a.waitForFunction(() => GR.nube.usuario()); await a.click('[data-n="5"]'); await a.fill("#o-texto", "Limpia y bien atendida"); await a.click("#form-opinion button.btn-primario"); await a.locator("#lista-opiniones", { hasText: "Limpia y bien atendida" }).waitFor();
    await c.goto(s.url + "opiniones.html?estacion=1"); const o = c.locator("#lista-opiniones", { hasText: "Limpia y bien atendida" }); await o.waitFor(); assert.doesNotMatch(await o.innerText(), /ejemplo\.com/);
    const id = await c.evaluate(async () => (await GR.nube.opinionesDe("1")).lista[0].id); await c.evaluate((i) => GR.nube.reportarOpinion(i, "spam"), id); assert.equal(await cuantos("reportes_opinion"), 1);
    await a.evaluate((i) => GR.nube.borrarOpinion(i), id); assert.equal(await cuantos("opiniones"), 0);
  });
  await t.test("salir limpia el dispositivo", async () => { await c.goto(s.url + "cuenta.html"); await c.waitForSelector("#nube-conectado:not(.oculto)"); await c.click("#nube-salir"); await c.waitForSelector("#nube-invitado:not(.oculto)"); assert.equal((await ver(c)).nombre || "", ""); assert.equal(await c.evaluate(() => localStorage.getItem("litrogo-sesion")), null); });
  await t.test("borrar la cuenta exige la contraseña y no deja rastro", async () => {
    await a.goto(s.url + "cuenta.html"); await a.waitForSelector("#nube-conectado:not(.oculto)"); await a.click("#nube-borrar"); await a.fill("#b-pass", "otra-clave-mala"); await a.click('#f-borrar button[type="submit"]'); await a.waitForTimeout(800); assert.equal(Number((await base.admin("select count(*) n from auth.users where email='ana@ejemplo.com'")).rows[0].n), 1);
    await a.fill("#b-pass", CLAVE); await a.click('#f-borrar button[type="submit"]'); await a.waitForSelector("#nube-invitado:not(.oculto)"); assert.equal(Number((await base.admin("select count(*) n from auth.users where email='ana@ejemplo.com'")).rows[0].n), 0); assert.equal(await cuantos("favoritos"), 0);
  });
  assert.deepEqual([a.errores, b.errores, c.errores], [[], [], []]);
});
