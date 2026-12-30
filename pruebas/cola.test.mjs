// La cola de sincronización en sus peores momentos, en Chrome y con la librería oficial de Supabase: peticiones
// colgadas, respuestas que llegan tarde, cambios de cuenta, dos pestañas y cierres de sesión a medias.
// El servidor es SIMULADO (pruebas/ayuda/servidor.mjs) y, como uno de verdad, sigue trabajando aunque el navegador se canse de esperar.
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { servir, abrirChrome, contexto, vigilar, reenviarA } from "./ayuda/web.mjs";
import { crearBase, estacion } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";

const config = readFileSync(new URL("../js/config.js", import.meta.url), "utf8"), CLAVE = "clave-de-prueba-1", PARALELO = { timeout: 90000 };
let s, sReal, nav;
before(async () => { [s, sReal, nav] = await Promise.all([servir({ "js/config.js": config + "\nwindow.LITROGO_CONFIG.ESPERA_MS = 2500;" }), servir(), abrirChrome()]); }, { timeout: 60000 });
after(async () => { await nav?.close(); s?.cerrar(); sReal?.cerrar(); });

/** Un mundo aparte por prueba: base, servidor y las cuentas pedidas. */
async function mundo(t, cuentas = ["ana"]) {
  const base = await crearBase(), sb = await crearServidor(base), uid = {}; t.after(() => sb.cerrar());
  await base.importar(Array.from({ length: 12 }, (_, i) => estacion(i + 1)));
  for (const c of cuentas) { uid[c] = await base.usuario(c + "@ejemplo.com"); sb.claves.set(c + "@ejemplo.com", { id: uid[c], contrasena: CLAVE }); }
  const red = { supabase: reenviarA(sb) }, ctx = await contexto(nav, red); t.after(() => ctx.close());
  // apunta cada escritura en la cuenta: cuándo empieza, cuándo termina para el navegador y con qué identidad va
  await ctx.addInitScript(() => {
    const f = window.fetch; window.escrituras = [];
    window.fetch = async (u, o = {}) => {
      if (!/\/rest\/v1\//.test(String(u)) || !o.method || o.method === "GET") return f(u, o);
      const quien = (() => { try { return JSON.parse(atob(new Headers(o.headers).get("authorization").split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; } catch { return null; } })();
      const x = { m: o.method, r: String(u).split("/rest/v1/")[1].split("?")[0], de: Date.now(), a: null, quien }; window.escrituras.push(x);
      try { return await f(u, o); } finally { x.a = Date.now(); }
    };
  });
  const abrir = async (servidor = s, pag = "favoritos.html") => { const p = await ctx.newPage(); p.errores = vigilar(p); p.on("dialog", (d) => d.accept()); await p.goto(servidor.url + pag); await p.waitForFunction(() => typeof GR === "object" && !!GR.nube); return p; };
  const m = { base, sb, uid, ctx, red, abrir };
  m.filas = async (tabla, que = "*", donde = "true") => (await base.admin(`select ${que} from public.${tabla} where ${donde} order by 1`)).rows;
  m.favs = async (c = "ana") => (await m.filas("favoritos", "gasolinera_id g", `usuario_id = '${uid[c]}'`)).map((f) => f.g).sort();
  return m;
}
const entrar = async (p, c = "ana") => { await p.evaluate(([correo, contrasena]) => GR.nube.entrar({ correo, contrasena }), [c + "@ejemplo.com", CLAVE]); await sinc(p); };
const sinc = (p) => p.evaluate(async () => { const r = await GR.nube.sincronizar(); return r?.avisos || []; });
const fav = (p, ...ids) => p.evaluate((l) => { for (const i of l) GR.favoritos.alternar({ id: i, rotulo: "MARCA " + i, direccion: "Calle", municipio: "Madrid", idMunicipio: "4354", lat: 40.4, lon: -3.7, precios: { g95: 1.5 } }); }, ids);
const favsLocal = (p) => p.evaluate(() => GR.favoritos.todos().map((f) => f.id).sort());
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
/** Nunca dos escrituras a la vez desde el navegador. */
const sinSolapes = (l) => { l = [...l].sort((a, b) => a.de - b.de); for (let i = 1; i < l.length; i++) assert.ok(l[i - 1].a !== null && l[i - 1].a <= l[i].de, `${l[i].m} ${l[i].r} empezó sin haber terminado ${l[i - 1].m} ${l[i - 1].r}`); };
const enRuta = (metodo, tabla, ms, veces = 1) => { let n = 0; return (m, r) => (m === metodo && r.endsWith("/" + tabla) && ++n <= veces ? ms : 0); };

// de dos en dos: las bases y el servidor simulado comparten este proceso, y con más a la vez el servidor no contesta en ESPERA_MS
describe("cola de sincronización", { concurrency: 2 }, () => {
test("petición de más de 30 s (con los tiempos reales): nada empieza hasta que la anterior ha terminado", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(sReal); await entrar(p); await p.evaluate(() => { window.escrituras = []; });
  m.sb.estado.demora = enRuta("POST", "favoritos", 34000);
  await fav(p, "1"); await pausa(300); await fav(p, "2"); await fav(p, "1");       // guarda la 1, guarda la 2 y quita la 1 con la primera colgada
  await pausa(37000); sinSolapes(await p.evaluate(() => window.escrituras));
  await sinc(p); assert.deepEqual([await favsLocal(p), await m.favs()], [["2"], ["2"]], "la que llegó tarde al servidor no resucita");
});
test("dos guardados seguidos, y guardar y quitar a la vez", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); m.sb.estado.demora = (x) => (x === "GET" ? 0 : 150);
  await fav(p, "1", "2"); await fav(p, "3"); await fav(p, "3"); await fav(p, "4"); await fav(p, "4"); await fav(p, "4"); await sinc(p); await sinc(p);
  sinSolapes(await p.evaluate(() => window.escrituras)); assert.deepEqual([await favsLocal(p), await m.favs()], [["1", "2", "4"], ["1", "2", "4"]]);
});
test("alta de alerta que se corta y llega tarde: ni se duplica ni vuelve si se ha quitado", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); m.sb.estado.demora = enRuta("POST", "alertas", 4000, 2);
  const alta = (id) => p.evaluate((i) => { GR.alertas.anadir({ tipo: "estacion", estacionId: i, nombre: "M", combustible: "g95", objetivo: 1.4 }); return GR.alertas.todas()[0].id; }, id);
  await alta("1"); const otra = await alta("2"); await pausa(5600);                  // las dos se cortan a los 2,5 s
  await p.evaluate((i) => GR.alertas.quitar(i), otra); await sinc(p); await pausa(4200); await sinc(p); await sinc(p);
  assert.deepEqual((await m.filas("alertas", "gasolinera_id g")).map((x) => x.g), ["1"]); assert.equal(await p.evaluate(() => GR.alertas.todas().length), 1);
});
test("dos cambios de nombre con el primero retrasado: gana el último", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); m.sb.estado.demora = enRuta("PATCH", "perfiles", 5000);
  const nombre = (n) => p.evaluate((x) => GR.perfil.guardar({ ...GR.perfil.leer(), nombre: x }), n);
  await nombre("Primero"); await pausa(400); await nombre("Segundo"); await pausa(6500); await sinc(p);
  assert.equal((await m.filas("perfiles", "nombre"))[0].nombre, "Segundo"); assert.equal(await p.evaluate(() => GR.perfil.leer().nombre), "Segundo");
});
test("cambio de cuenta con una sincronización en marcha: nada pasa de una a otra y lo pendiente espera a su dueña", PARALELO, async (t) => {
  const m = await mundo(t, ["ana", "beto"]), p = await m.abrir(); await entrar(p); await fav(p, "1"); await sinc(p);
  m.sb.estado.fallar = (r) => /repostajes|favoritos/.test(r);                       // Ana guarda algo que no llega a subirse
  await fav(p, "2"); await p.evaluate(() => { GR.repostajes.anadir({ estacionId: "1", combustible: "g95", fecha: Date.now() - 86400000, litros: 40, precio: 1.5, importe: 60, lleno: true }); GR.perfil.guardar({ ...GR.perfil.leer(), nombre: "Ana" }); }); await sinc(p);
  m.sb.estado.fallar = null; m.sb.estado.demora = (x, r) => (/favoritos|vehiculos/.test(r) ? 900 : 0);
  await p.evaluate(() => { window.escrituras = []; GR.nube.sincronizar(); }); await pausa(300);
  await p.evaluate(([c]) => GR.nube.entrar({ correo: "beto@ejemplo.com", contrasena: c }), [CLAVE]); await sinc(p); await sinc(p); m.sb.estado.demora = null;
  assert.deepEqual([await favsLocal(p), await m.favs("beto")], [[], []]); assert.equal((await m.filas("repostajes", "*", `usuario_id = '${m.uid.beto}'`)).length, 0);
  assert.equal(await p.evaluate(() => GR.repostajes.todos().length), 0); assert.notEqual((await m.filas("perfiles", "nombre", `id = '${m.uid.beto}'`))[0].nombre, "Ana");
  await p.evaluate(() => GR.nube.salir()); assert.deepEqual(await favsLocal(p), []);
  await entrar(p, "ana"); await sinc(p); assert.deepEqual(await m.favs("ana"), ["1", "2"]); assert.equal((await m.filas("repostajes", "*", `usuario_id = '${m.uid.ana}'`)).length, 1, "lo de Ana no se ha perdido");
});
test("salir con una subida en marcha: termina, no se pierde nada y el dispositivo queda limpio", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); m.sb.estado.demora = enRuta("POST", "favoritos", 1500);
  await fav(p, "5"); await pausa(200); await p.evaluate(() => GR.nube.salir()); await pausa(2500);
  assert.deepEqual([await m.favs(), await favsLocal(p)], [["5"], []]); assert.equal(await p.evaluate(() => localStorage.getItem("litrogo-sesion")), null);
});
test("borrar la cuenta con una subida en marcha: no queda nada aquí ni allí", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); m.sb.estado.demora = enRuta("POST", "favoritos", 1500);
  await fav(p, "5"); await pausa(200); await p.evaluate((c) => GR.nube.borrarCuenta(c), CLAVE); await pausa(2500);
  assert.equal((await m.base.admin("select 1 from auth.users")).rows.length, 0); assert.deepEqual([(await m.filas("favoritos")).length, await favsLocal(p)], [0, []]);
});
test("borrar la cuenta y perder la respuesta: se comprueba si de verdad se ha borrado", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); await fav(p, "5"); await sinc(p); m.sb.estado.trasEjecutar = (_, r) => r.endsWith("/borrar_mi_cuenta");
  m.sb.claves.set("ana@ejemplo.com", { get id() { return m.uid.ana; }, get contrasena() { return m.borrada ? "ya-no-existe" : CLAVE; } });
  const quitar = m.sb.estado.trasEjecutar; m.sb.estado.trasEjecutar = (a, r) => { const x = quitar(a, r); if (x) m.borrada = true; return x; };
  assert.equal(await p.evaluate((c) => GR.nube.borrarCuenta(c).then(() => "ok", (e) => e.message), CLAVE), "ok");
  assert.equal((await m.base.admin("select 1 from auth.users")).rows.length, 0); assert.deepEqual(await favsLocal(p), []);
});
test("fallos seguidos y vuelta: se reintenta sin duplicar", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); let n = 0; m.sb.estado.fallar = (r) => r.endsWith("/favoritos") && ++n <= 3;
  await fav(p, "1", "2"); await sinc(p); m.sb.estado.trasEjecutar = enRuta("POST", "repostajes", 1);         // se guarda, pero la respuesta se pierde
  await p.evaluate(() => { GR.repostajes.anadir({ estacionId: "1", combustible: "g95", fecha: Date.now() - 86400000, litros: 40, precio: 1.5, importe: 60, lleno: true }); }); await sinc(p); await sinc(p);
  assert.deepEqual(await m.favs(), ["1", "2"]); assert.equal((await m.filas("repostajes")).length, 1); assert.equal(await p.evaluate(() => GR.repostajes.todos().filter((r) => r.subido).length), 1);
});
test("dos pestañas sincronizando a la vez no escriben a la vez ni duplican", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); const q = await m.abrir(); await q.waitForFunction(() => GR.nube.usuario()); await sinc(q);
  m.sb.estado.fallar = () => true; await p.evaluate(() => { window.escrituras = []; for (const i of ["1", "2", "3"]) GR.alertas.anadir({ tipo: "estacion", estacionId: i, nombre: "M", combustible: "g95", objetivo: 1.4 }); }); await sinc(p); await q.evaluate(() => { window.escrituras = []; });
  m.sb.estado.fallar = null; m.sb.estado.demora = () => 120; await Promise.all([sinc(p), sinc(q)]);
  sinSolapes([...(await p.evaluate(() => window.escrituras)), ...(await q.evaluate(() => window.escrituras))].filter((x) => x.de)); assert.equal((await m.filas("alertas")).length, 3);
});
test("quitar algo antes de que cargue la librería de cuentas (o sin conexión): no reaparece", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); await fav(p, "1", "2"); await sinc(p);
  m.red.sinCDN = true; await p.reload(); await p.waitForFunction(() => typeof GR === "object" && !!GR.nube); await fav(p, "1"); await p.evaluate(() => GR.perfil.guardar({ ...GR.perfil.leer(), nombre: "Sin red" }));
  m.red.sinCDN = false; await p.reload(); await p.waitForFunction(() => typeof GR === "object" && GR.nube?.usuario()); await sinc(p); await sinc(p);
  assert.deepEqual([await favsLocal(p), await m.favs()], [["2"], ["2"]]); assert.equal((await m.filas("perfiles", "nombre"))[0].nombre, "Sin red");
});
test("salir sin poder cargar la librería avisa de lo que se perdería", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); m.red.sinCDN = true; await p.reload(); await p.waitForFunction(() => typeof GR === "object" && !!GR.nube); await fav(p, "7");
  assert.equal(await p.evaluate(() => GR.nube.salir().then(() => "ha salido", (e) => e.pendientes)), 1); assert.deepEqual(await favsLocal(p), ["7"]);
  await p.evaluate(() => GR.nube.salir({ forzar: true })); assert.deepEqual(await favsLocal(p), []);
});
test("editar el vehículo mientras se sincroniza, o si el servidor lo rechaza, no pierde el cambio", PARALELO, async (t) => {
  const m = await mundo(t), p = await m.abrir(); await entrar(p); const editar = (c) => p.evaluate((x) => GR.perfil.guardar({ ...GR.perfil.leer(), marca: "Seat", modelo: "Ibiza", ...x }), c);
  await editar({ consumo: 5 }); await sinc(p); m.sb.estado.demora = (x, r) => (r.endsWith("/vehiculos") ? 700 : 0); p.evaluate(() => { GR.nube.sincronizar(); }); await pausa(350);
  await editar({ consumo: 7 }); await pausa(900); assert.equal(await p.evaluate(() => GR.vehiculos.principal().consumo), 7, "la sincronización en marcha no lo pisa");
  await sinc(p); await sinc(p); assert.equal(Number((await m.filas("vehiculos", "consumo_medio c"))[0].c), 7); m.sb.estado.demora = null;
  m.sb.estado.fallar = (r) => r.endsWith("/vehiculos"); await editar({ consumo: 8 }); await sinc(p); m.sb.estado.fallar = null; assert.equal(await p.evaluate(() => GR.vehiculos.principal().consumo), 8);
  await sinc(p); assert.equal(Number((await m.filas("vehiculos", "consumo_medio c"))[0].c), 8);
});
test("salir no deja preferencias ni datos para la siguiente cuenta", PARALELO, async (t) => {
  const m = await mundo(t, ["ana", "beto"]), p = await m.abrir(); await entrar(p);
  await p.evaluate(() => { GR.perfil.guardar({ ...GR.perfil.leer(), nombre: "Ana", combustible: "glp", radio: 33, ubicacion: "nunca" }); GR.guardar("ultimoOrigen", { lat: 1, lon: 1 }); GR.guardar("calcHabitualManual", true); }); await sinc(p); await p.evaluate(() => GR.nube.salir());
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k !== "gr_tema")), []);
  await entrar(p, "beto"); const v = await p.evaluate(() => GR.perfil.leer()); assert.deepEqual([v.nombre === "Ana", v.combustible, v.radio], [false, "g95", 10]);
  assert.equal((await m.filas("perfiles", "preferencias p", `id = '${m.uid.beto}'`))[0].p.combustible, "g95");
});
test("ninguna escritura lleva la identidad de otra cuenta", PARALELO, async (t) => {
  const m = await mundo(t, ["ana", "beto"]), p = await m.abrir(); await entrar(p); m.sb.estado.demora = () => 200; await fav(p, "1", "2", "3", "4");
  await p.evaluate((c) => GR.nube.entrar({ correo: "beto@ejemplo.com", contrasena: c }), CLAVE); await fav(p, "9"); await sinc(p); await sinc(p); await pausa(500);
  assert.deepEqual([await m.favs("beto"), await favsLocal(p)], [["9"], ["9"]]); assert.ok((await m.favs("ana")).every((x) => x !== "9"));
});
});
