// Contra los servicios REALES (hace falta internet). Solo lectura, pocas peticiones.
import { test } from "node:test";
import assert from "node:assert/strict";
import "../../js/calculos.js";
const C = globalThis.LitroCalc, API = "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/";
/* Si el servicio está caído la prueba sale como OMITIDA y con el motivo: ni es un fallo de LitroGo ni un aprobado. */
class Caido extends Error {}
const pedir = async (u) => {
  let r; const host = new URL(u).hostname;
  try { r = await fetch(u, { headers: { Accept: "application/json", Origin: "https://eldaannn23.github.io" }, signal: AbortSignal.timeout(50000) }); }
  catch (e) { throw new Caido(`${host} no responde (${e.name}: ${e.cause?.code || e.message})`); }
  if (r.status === 429 || r.status >= 500) throw new Caido(`${host} contesta ${r.status}`);
  assert.equal(r.status, 200, `${u}: el servicio rechaza la petición de LitroGo`);
  const txt = await r.text(); let j; try { j = JSON.parse(txt); } catch { throw new Caido(`${host} no ha devuelto datos, sino: ${txt.slice(0, 60)}`); }
  return { j, cors: r.headers.get("access-control-allow-origin") };
};
const prueba = (nombre, fn) => test(nombre, async (t) => { try { await fn(t); } catch (e) { if (!(e instanceof Caido)) throw e; console.log("⚠ SERVICIO EXTERNO CAÍDO: " + e.message); t.skip("NO COMPROBADA: " + e.message); } });

prueba("listado completo: tamaño, fecha, sin duplicados y precios razonables", async () => {
  const { j, cors } = await pedir(API + "EstacionesTerrestres/");
  assert.ok(cors === "*" || cors?.includes("github"), "CORS");
  const d = C.leerListado(j, 8000);
  const edad = C.antiguedad(d.instante); assert.ok(edad.horas > -0.2, "fecha futura: " + d.fecha);
  if (edad.estado !== "actual") console.log(`⚠ EL MINISTERIO PUBLICA CON RETRASO: ${d.fecha} (${Math.round(edad.horas)} h). La web lo avisa; no es un fallo de LitroGo.`);
  assert.equal(new Set(j.ListaEESSPrecio.map((e) => e.IDEESS)).size, j.ListaEESSPrecio.length, "duplicados");
  for (const c of C.COMBUSTIBLES) { const p = d.estaciones.map((e) => e.precios[c.id]).filter(Boolean); assert.ok(p.length > 50, c.nombre); assert.ok(C.mediana(p) > 0.5 && C.mediana(p) < 2.6, `${c.nombre} ${C.mediana(p)}`); }
  const porProv = {}; d.estaciones.forEach((e) => (porProv[e.idProvincia] = (porProv[e.idProvincia] || 0) + 1));
  assert.equal(Object.keys(porProv).length, 52); assert.ok(Math.min(...Object.values(porProv)) >= 5, "mínimo por provincia"); // js/comun.js rechaza menos de 5
  // las provincias que se piden para una búsqueda contienen TODAS las gasolineras del círculo
  // con el radio máximo (50 km) y desde TODAS las gasolineras; por latitud, para no comparar cada una con todas
  const orden = [...d.estaciones].sort((x, y) => x.lat - y.lat); let mal = 0, i = 0;
  for (const o of orden) {
    const ids = new Set(C.provinciasEn(o.lat, o.lon, 50)); while (orden[i].lat < o.lat - 0.46) i++;
    for (let k = i; k < orden.length && orden[k].lat <= o.lat + 0.46; k++) if (!ids.has(orden[k].idProvincia) && C.distanciaKm(o.lat, o.lon, orden[k].lat, orden[k].lon) <= 50) mal++;
  }
  assert.equal(mal, 0, "gasolineras fuera de las provincias pedidas");
  const h = d.estaciones.map((e) => C.abierta(e.horario)); const claros = h.filter((x) => x !== null).length / h.length;
  assert.ok(claros > 0.9, "horarios interpretados: " + claros);
});
prueba("provincia e histórico por municipio y combustible", async () => {
  const [p, h] = await Promise.all([pedir(API + "EstacionesTerrestres/FiltroProvincia/28"), (() => { const a = new Date(Date.now() - 3 * 86400000), f = `${String(a.getDate()).padStart(2, "0")}-${String(a.getMonth() + 1).padStart(2, "0")}-${a.getFullYear()}`; return pedir(`${API}EstacionesTerrestresHist/FiltroMunicipioProducto/${f}/4354/1`); })()]);
  assert.ok(C.leerListado(p.j, 300).estaciones.every((e) => e.idProvincia === "28"));
  assert.ok(h.j.ListaEESSPrecio.length > 20 && C.num(h.j.ListaEESSPrecio[0].PrecioProducto) > 0.5);
});
prueba("direcciones y rutas", async () => {
  const [ph, os] = await Promise.all([pedir("https://photon.komoot.io/api/?limit=3&bbox=-18.5,27,4.6,44.5&q=Toledo"), pedir("https://router.project-osrm.org/table/v1/driving/-3.7038,40.4168;-3.69,40.43?sources=0&annotations=distance,duration")]);
  assert.ok(ph.j.features.some((f) => f.properties.countrycode === "ES"));
  assert.ok(os.j.distances[0][1] > 500 && os.j.distances[0][1] < 10000);
});
