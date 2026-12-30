// Fallos encontrados en la revisión conjunta de los PR 1 y 2, en Chrome. Cada prueba fallaba antes de corregirlo.
// El servidor de cuentas es SIMULADO, con las mismas políticas RLS.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { servir, abrirChrome, contexto, vigilar, guardado, SOL, reenviarA, ahora } from "./ayuda/web.mjs";
import { crearBase, estacion } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";

let s, nav, base, sb, n = 0;
before(async () => { [s, nav, base] = await Promise.all([servir(), abrirChrome(), crearBase()]); sb = await crearServidor(base); await base.importar(Array.from({ length: 12 }, (_, i) => estacion(i + 1))); }, { timeout: 60000 });
after(async () => { await nav?.close(); s?.cerrar(); sb?.cerrar(); });

const CLAVE = "clave-de-prueba-1", ZONA = { prefUbicacion: "no", ultimoOrigen: { ...SOL, nombre: "Sol" }, radio: 10, combustible: "g95" };
const abrir = async (ruta, datos = ZONA, red = {}) => { const ctx = await contexto(nav, Object.assign(red, { supabase: reenviarA(sb) })); await guardado(ctx, datos); const p = await ctx.newPage(); p.errores = vigilar(p); p.on("dialog", (d) => d.accept()); await p.goto(s.url + ruta); return p; };
const crear = async (correo = `u${++n}@ejemplo.test`) => { const id = await base.usuario(correo); sb.claves.set(correo, { id, contrasena: CLAVE }); return { correo, id }; };
const entrar = async (p, { correo }) => { await p.waitForSelector("#nube-invitado:not(.oculto)"); await p.fill("#e-correo", correo); await p.fill("#e-pass", CLAVE); await p.click('#f-entrar button[type="submit"]'); await p.waitForSelector("#nube-conectado:not(.oculto)"); await sinc(p); };
const sinc = (p) => p.evaluate(async () => (await GR.nube.sincronizar())?.avisos || []);
const toast = (p, t) => p.locator(".toast").filter({ hasText: t }).first().waitFor();
const filas = async (sql, p) => (await base.admin(sql, p)).rows;
const repostaje = { estacionId: "1", nombre: "M", combustible: "g95", litros: 40, precio: 1.5, importe: 60, km: null, lleno: true, mediaZona: null };
const cerrar = async (...ps) => { for (const p of ps) { assert.deepEqual(p.errores, []); await p.context().close(); } };

describe("revisión", { concurrency: 3 }, () => {
  it("quitar un coche conserva sus repostajes en la cuenta y en los dos dispositivos", async () => {
    const u = await crear(), [a, b] = await Promise.all([abrir("cuenta.html"), abrir("cuenta.html")]); await entrar(a, u);
    await a.evaluate((r) => { const v = GR.vehiculos.anadir({ marca: "Seat", modelo: "Ibiza", combustible: "g95", consumo: 5, deposito: 45 }); GR.repostajes.anadir({ ...r, vehiculoId: v.id, fecha: Date.now() - 86400000 }); }, repostaje);
    assert.deepEqual(await sinc(a), []); await entrar(b, u); assert.equal(await b.evaluate(() => GR.repostajes.todos().length), 1);
    await a.evaluate(() => GR.vehiculos.quitar(GR.vehiculos.todos().find((v) => !v.principal).id)); await sinc(a); await sinc(b);
    assert.deepEqual(await filas("select vehiculo_id from repostajes where usuario_id = $1", [u.id]), [{ vehiculo_id: null }]); for (const p of [a, b]) assert.equal(await p.evaluate(() => GR.repostajes.todos().length), 1); await cerrar(a, b);
  });
  it("reportar una opinión desde la página, con uno de los motivos que admite la base", async () => {
    const autor = await crear(), u = await crear(); await base.user(autor.id, "insert into opiniones (gasolinera_id, valoracion, comentario) values ('2', 1, 'Opinión para reportar')");
    const p = await abrir("cuenta.html", { ...ZONA, recientes: [{ id: "2", rotulo: "M", direccion: "C", municipio: "Madrid", ...SOL, precios: {} }] }); await entrar(p, u); await p.goto(s.url + "opiniones.html?estacion=2");
    await p.click('[data-op="reportar"]'); await p.selectOption("[data-motivo]", "ofensiva"); await toast(p, "Gracias por avisar");
    assert.deepEqual(await filas("select motivo from reportes_opinion where usuario_id = $1", [u.id]), [{ motivo: "ofensiva" }]); await cerrar(p);
  });
  it("una opinión oculta por moderación no se anuncia como pública al volver a escribirla", async () => {
    const u = await crear(); await base.user(u.id, "insert into opiniones (gasolinera_id, valoracion, comentario) values ('3', 1, 'Opinión que se oculta')"); await base.admin("update opiniones set estado = 'pendiente' where usuario_id = $1", [u.id]);
    const p = await abrir("cuenta.html", { ...ZONA, recientes: [{ id: "3", rotulo: "M", direccion: "C", municipio: "Madrid", ...SOL, precios: {} }] }); await entrar(p, u); await p.goto(s.url + "opiniones.html?estacion=3"); await p.waitForFunction(() => GR.nube.usuario());
    await p.click('[data-n="5"]'); await p.fill("#o-nombre", "Ana"); await p.fill("#o-texto", "La vuelvo a escribir"); await p.click("#form-opinion button.btn-primario"); await toast(p, "pendiente de revisión"); await cerrar(p);
  });
  it("lo que el formulario de repostajes acepta, la cuenta también", async () => {
    const p = await abrir("repostajes.html"); await p.waitForFunction(() => document.querySelector("#r-precio").value);
    const poner = async (l, pr, im, km = "") => { for (const [k, v] of Object.entries({ litros: l, precio: pr, importe: im, km })) await p.fill("#r-" + k, String(v)); await p.click('#form-repostaje button[type="submit"]'); };
    await poner(40, 1.5, 65); await toast(p, "no puede ser mayor"); await poner(40, 1.5, 60, 9999999); await toast(p, "kilómetros"); assert.equal(await p.evaluate(() => GR.repostajes.todos().length), 0);
    for (const [l, pr, im] of [[40, 1.5, 60.65], [40, 1.5, 48], [0.5, 1.519, 0.76], [33.33, 1.459, 48.63]]) await poner(l, pr, im);
    await p.waitForFunction(() => GR.repostajes.todos().length === 4); const u = await crear(); await p.goto(s.url + "cuenta.html"); await entrar(p, u); assert.deepEqual(await sinc(p), []);
    assert.equal((await filas("select 1 from repostajes where usuario_id = $1", [u.id])).length, 4); await cerrar(p);
  });
  it("guardar varias cosas seguidas no las sube dos veces ni da avisos falsos", async () => {
    const u = await crear(), p = await abrir("cuenta.html"); await entrar(p, u); await p.evaluate(() => { window.avisos = []; const t = GR.toast; GR.toast = (...a) => { avisos.push(a[0] + " " + a[1]); return t(...a); }; });
    const pet = sb.peticiones.length;
    await p.evaluate((r) => { for (let i = 0; i < 4; i++) GR.repostajes.anadir({ ...r, vehiculoId: null, fecha: Date.now() - i * 3600000 }); GR.vehiculos.anadir({ marca: "Seat", modelo: "León", combustible: "g95", consumo: 5, deposito: 45 }); }, repostaje);
    await sinc(p); await p.waitForFunction(() => GR.repostajes.todos().every((r) => r.subido)); assert.deepEqual(await p.evaluate(() => avisos), []);
    const altas = sb.autores.filter((_, i) => i >= pet && sb.peticiones[i] === "POST /rest/v1/repostajes");
    assert.equal(altas.filter((x) => x === u.id).length, 4); assert.equal((await filas("select 1 from repostajes where usuario_id = $1", [u.id])).length, 4); await cerrar(p);
  });
  it("borrar un repostaje mientras se está subiendo no lo resucita", async () => {
    const u = await crear(), p = await abrir("cuenta.html"); await entrar(p, u);
    await p.evaluate(async (r) => { const x = GR.repostajes.anadir({ ...r, vehiculoId: null, fecha: Date.now() - 3600000 }); await new Promise((ok) => setTimeout(ok, 5)); GR.repostajes.quitar(x.id); }, repostaje);
    await sinc(p); await sinc(p); assert.equal(await p.evaluate(() => GR.repostajes.todos().length), 0); assert.equal((await filas("select 1 from repostajes where usuario_id = $1", [u.id])).length, 0); await cerrar(p);
  });
  it("salir no deja en el dispositivo ninguna gasolinera ni marca de la cuenta", async () => {
    const u = await crear(), p = await abrir("cuenta.html"); await entrar(p, u); await p.evaluate(() => { for (const k of ["comparar", "histSel", "nubeVehiculos"]) GR.guardar(k, k === "comparar" ? [{ id: "1" }] : "1"); });
    await Promise.all([p.waitForNavigation(), p.click("#nube-salir")]); // la página se recarga al salir
    assert.equal(await p.evaluate(() => localStorage.getItem("litrogo-sesion")), null); await p.waitForTimeout(1000); assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => /comparar|histSel|nube/.test(k))), []); await cerrar(p);
  });
  it("«Borrar mis datos» cierra la sesión de verdad aunque quede algo sin subir", async () => {
    const u = await crear(), p = await abrir("cuenta.html"); await entrar(p, u);
    await p.evaluate(() => { for (let i = 0; i < 4; i++) GR.vehiculos.anadir({ marca: "Coche", modelo: "N" + i, combustible: "g95", consumo: 5, deposito: 45 }); }); assert.ok((await sinc(p)).length, "pasa del límite: queda sin subir");
    const pet = sb.peticiones.length; await Promise.all([p.waitForNavigation(), p.click("#p-borrar")]); assert.ok(sb.peticiones.slice(pet).includes("POST /auth/v1/logout")); assert.equal(await p.evaluate(() => localStorage.getItem("litrogo-sesion")), null); await cerrar(p);
  });
  it("una respuesta más vieja que la guardada no la sustituye", async () => {
    const red = {}, p = await abrir("buscador.html", ZONA, red); await p.waitForSelector("#lista .tarjeta .precio"); const buena = await p.evaluate(async (o) => (await GR.datosZona(o.lat, o.lon, 10)).instante, SOL);
    await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open("gasoradar"); r.onsuccess = () => { const st = r.result.transaction("datos", "readwrite").objectStore("datos"); st.getAllKeys().onsuccess = (e) => { let f = e.target.result.length; e.target.result.forEach((k) => { st.get(k).onsuccess = (x) => { const b = x.target.result; if (b.guardado) b.guardado -= 40 * 60000; st.put(b, k).onsuccess = () => { if (!--f) ok(); }; }; }); }; }; }));
    red.fecha = ahora() - 5 * 3600000; red.lista = red.lista.map((e) => ({ ...e, "Precio Gasolina 95 E5": "0,999" })); await p.reload(); await p.waitForSelector("#lista .tarjeta .precio"); await p.waitForTimeout(1200);
    const d = await p.evaluate(async (o) => { const d = await GR.datosZona(o.lat, o.lon, 10); return { i: d.instante, min: Math.min(...d.estaciones.map((e) => e.precios.g95 || 9)) }; }, SOL); assert.equal(d.i, buena); assert.ok(d.min > 1); await cerrar(p);
  });
  it("el historial propio no apunta como de hoy un precio de otro día", async () => {
    const red = { fecha: ahora() - 26 * 3600000 }, p = await abrir("buscador.html", ZONA, red); await p.waitForSelector("#lista .tarjeta .precio");
    await p.evaluate(async (o) => { const d = await GR.datosZona(o.lat, o.lon, 10); GR.favoritos.alternar(d.estaciones[0]); }, SOL); assert.deepEqual(await p.evaluate(() => Object.values(GR.leer("historial", {})).flatMap((h) => Object.keys(h))), []); await cerrar(p);
  });
});
