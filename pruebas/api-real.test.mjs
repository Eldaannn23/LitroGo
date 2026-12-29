// Contra los servicios REALES (hace falta internet). Solo lectura, pocas peticiones.
import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/calculos.js";
const C = globalThis.LitroCalc, API = "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/";
const pedir = async (u) => { const r = await fetch(u, { headers: { Accept: "application/json", Origin: "https://eldaannn23.github.io" }, signal: AbortSignal.timeout(50000) }); assert.equal(r.status, 200, u); return { j: await r.json(), cors: r.headers.get("access-control-allow-origin") }; };

test("listado completo: tamaño, fecha, sin duplicados y precios razonables", async () => {
  const { j, cors } = await pedir(API + "EstacionesTerrestres/");
  assert.ok(cors === "*" || cors?.includes("github"), "CORS");
  const d = C.leerListado(j, 8000);
  assert.equal(C.antiguedad(d.instante).estado, "actual", "fecha " + d.fecha);
  assert.equal(new Set(j.ListaEESSPrecio.map((e) => e.IDEESS)).size, j.ListaEESSPrecio.length, "duplicados");
  for (const c of C.COMBUSTIBLES) { const p = d.estaciones.map((e) => e.precios[c.id]).filter(Boolean); assert.ok(p.length > 50, c.nombre); assert.ok(C.mediana(p) > 0.5 && C.mediana(p) < 2.6, `${c.nombre} ${C.mediana(p)}`); }
  const porProv = {}; d.estaciones.forEach((e) => (porProv[e.idProvincia] = (porProv[e.idProvincia] || 0) + 1));
  assert.equal(Object.keys(porProv).length, 52); assert.ok(Math.min(...Object.values(porProv)) >= 5, "mínimo por provincia"); // js/comun.js rechaza menos de 5
  // las provincias que se piden para una búsqueda contienen TODAS las gasolineras del círculo
  let mal = 0;
  for (let i = 0; i < 400; i++) {
    const o = d.estaciones[(i * 7919) % d.estaciones.length], ids = new Set(C.provinciasEn(o.lat, o.lon, 25));
    mal += d.estaciones.filter((e) => C.distanciaKm(o.lat, o.lon, e.lat, e.lon) <= 25 && !ids.has(e.idProvincia)).length;
  }
  assert.equal(mal, 0, "gasolineras fuera de las provincias pedidas");
  const h = d.estaciones.map((e) => C.abierta(e.horario)); const claros = h.filter((x) => x !== null).length / h.length;
  assert.ok(claros > 0.9, "horarios interpretados: " + claros);
});
test("provincia e histórico por municipio y combustible", async () => {
  const [p, h] = await Promise.all([pedir(API + "EstacionesTerrestres/FiltroProvincia/28"), (() => { const a = new Date(Date.now() - 3 * 86400000), f = `${String(a.getDate()).padStart(2, "0")}-${String(a.getMonth() + 1).padStart(2, "0")}-${a.getFullYear()}`; return pedir(`${API}EstacionesTerrestresHist/FiltroMunicipioProducto/${f}/4354/1`); })()]);
  assert.ok(C.leerListado(p.j, 300).estaciones.every((e) => e.idProvincia === "28"));
  assert.ok(h.j.ListaEESSPrecio.length > 20 && C.num(h.j.ListaEESSPrecio[0].PrecioProducto) > 0.5);
});
test("direcciones y rutas", async () => {
  const [ph, os] = await Promise.all([pedir("https://photon.komoot.io/api/?limit=3&bbox=-18.5,27,4.6,44.5&q=Toledo"), pedir("https://router.project-osrm.org/table/v1/driving/-3.7038,40.4168;-3.69,40.43?sources=0&annotations=distance,duration")]);
  assert.ok(ph.j.features.some((f) => f.properties.countrycode === "ES"));
  assert.ok(os.j.distances[0][1] > 500 && os.j.distances[0][1] < 10000);
});
