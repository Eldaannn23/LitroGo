// Ejecuta la Edge Function de verdad (con Deno) contra la base de pruebas.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { crearBase } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";
import { arrancarFuncion, cruda, lista, madrid } from "./ayuda/funcion.mjs";

let base, sb, fn, respuesta;
before(async () => { base = await crearBase(); sb = await crearServidor(base); fn = await arrancarFuncion(sb, { puerto: 8791 }); }, { timeout: 60000 });
after(() => { fn?.cerrar(); sb?.cerrar(); });
const llamar = (s) => { fn.respuesta = respuesta; return fn.llamar(s); };
const precio = async () => Number((await base.admin("select precio from precios_actuales where gasolinera_id = '1' and combustible_id = 'g95'")).rows[0]?.precio);

test("sin el secreto correcto no hace nada", async () => {
  assert.equal((await llamar("otro")).st, 401);
  assert.equal((await llamar("")).st, 401);
  assert.equal(sb.peticiones.length, 0);
});
test("comprobar el secreto (lo usa programar_importacion.sql) no importa nada", async () => {
  respuesta = { st: 503 }; const pedir = (s, body) => fetch("http://127.0.0.1:8791/", { method: "POST", headers: { "x-litrogo-cron": s }, body }).then(async (r) => [r.status, await r.json()]);
  assert.deepEqual(await pedir("secreto", '{"comprobar": true}'), [200, { comprobacion: "litrogo", base: true }]); assert.equal((await pedir("otro", '{"comprobar": true}'))[0], 401);
  sb.estado.fallar = () => true; try { assert.equal((await pedir("secreto", '{"comprobar": true}'))[0], 500); } finally { sb.estado.fallar = null; }
  assert.equal(Number((await base.admin("select count(*) from importaciones")).rows[0].count), 0);
});
test("si no se llega al Ministerio, el error dice el fallo de cada dirección y si la función está fuera de la UE", async () => {
  for (const [region, fuera] of [["us-east-1", true], ["eu-west-2", true], ["eu-central-2", true], ["eu-central-1", false], ["", false]]) {
    const f = await arrancarFuncion(sb, { puerto: 8798, env: { SB_REGION: region, MINISTERIO_API: "http://127.0.0.1:1/" } });
    try { const r = await f.llamar(); assert.equal(r.st, 502); assert.match(r.j.error, /^127\.0\.0\.1: /); assert.equal(/solo admite conexiones desde la Unión Europea/.test(r.j.error), fuera, region + " " + r.j.error); } finally { f.cerrar(); }
  }
  await base.admin("delete from importaciones");
});
test("importa precios, descarta coordenadas imposibles y admite repetidas", async () => {
  respuesta = lista([cruda(1), cruda(1, "1,900"), cruda(2), cruda(4), cruda(3, "1,600", { Latitud: "0,000000" }), cruda("", "1,100"), cruda(5, "0,2004")], madrid(Date.now() - 3600000));
  const r = await llamar();
  assert.equal(r.st, 200, JSON.stringify(r.j)); assert.equal(r.j.descartadas, 3); assert.deepEqual([r.j.estaciones, r.j.precios], [4, 7], "la repetida, la imposible y la que no tiene número no cuentan");
  assert.ok(Math.abs(Date.parse(r.j.fecha) - (Date.now() - 3600000)) < 60000, "hora de Madrid bien convertida");
  assert.equal(await precio(), 1.5);
});
test("respuestas malas (caída, incompleta, sin fecha, antigua) no tocan los precios y quedan registradas", async () => {
  const buenas = [cruda(1, "0,999"), cruda(2), cruda(3)];
  for (const [mala, motivo] of [[{ st: 503 }, /503/], [lista(buenas.slice(0, 2)), /incompleta/], [lista(buenas, undefined, "ERROR"), /incompleta/], [lista(buenas, ""), /fecha/], [lista(buenas, "01/01/2026 10:00:00"), /antiguos/], [lista(buenas, "29/03/2026 02:30:00"), /fecha válida/], [lista([cruda(1), cruda(1), cruda(1), cruda(1)]), /incompleta/]]) {
    respuesta = mala; const r = await llamar();
    assert.equal(r.st, 502); assert.match(r.j.error, motivo); assert.equal(await precio(), 1.5);
  }
  assert.equal(Number((await base.admin("select count(*) from importaciones where error is not null")).rows[0].count), 7);
});
test("se recupera en la siguiente ejecución y guarda el historial", async () => {
  respuesta = lista([cruda(1, "1,450"), cruda(2), cruda(3), cruda(4)]);
  assert.equal((await llamar()).st, 200); assert.equal(await precio(), 1.45);
  assert.equal(Number((await base.admin("select count(*) from historial_precios where gasolinera_id = '1' and combustible_id = 'g95'")).rows[0].count), 2);
});

test("fallo a mitad (cualquier lote, la publicación, base caída): siguen los precios anteriores y la siguiente se recupera", async () => {
  const foto = async () => JSON.stringify((await base.admin("select gasolinera_id, combustible_id, precio::text, fecha_ministerio from precios_actuales order by 1, 2")).rows);
  const l = (g95) => Array.from({ length: 5 }, (_, i) => cruda(i + 1, g95)); // 3 lotes de 2
  respuesta = lista(l("1,450")); assert.equal((await llamar()).st, 200); const antes = await foto();
  for (const [ruta, desde] of [["cargar_lote", 1], ["cargar_lote", 2], ["cargar_lote", 3], ["publicar_importacion", 1], ["iniciar_importacion", 1]]) {
    let n = 0; sb.estado.fallar = (u) => u.endsWith("/rpc/" + ruta) && ++n >= desde;
    respuesta = lista(l("1,100")); const r = await llamar(); sb.estado.fallar = null;
    assert.equal(r.st, 500, ruta + desde); assert.equal(await foto(), antes, `${ruta} ${desde}: precios intactos`);
    assert.equal(Number((await base.admin("select count(*) from importaciones_lotes")).rows[0].count), 0, "la zona de espera queda limpia");
  }
  let n = 0; sb.estado.fallar = (u) => u.endsWith("/rpc/cargar_lote") && ++n === 2; // un solo corte: se reintenta
  const r = await llamar(); sb.estado.fallar = null; assert.equal(r.st, 200, JSON.stringify(r.j)); assert.equal(await precio(), 1.1);
  assert.equal(Number((await base.admin("select count(distinct fecha_ministerio) from precios_actuales")).rows[0].count), 1);
});
test("fechas del Ministerio imposibles o futuras no se importan", async () => {
  for (const f of ["31/02/2026 10:00:00", "01/01/2099 10:00:00", "29/12/2026 25:00:00"]) { respuesta = lista([cruda(1), cruda(2), cruda(3), cruda(4), cruda(5)], f); assert.equal((await llamar()).st, 502, f); }
});
test("una respuesta con fichas raras no tira la importación, y una fecha del año 26 no pasa por buena", async () => {
  respuesta = lista([null, "x", cruda(1, "1,1"), cruda(1, "1,9"), { ...cruda(2), IDEESS: 2 }, cruda(3, "1,5abc"), cruda(4, "1.450,5"), cruda(5, "1,2996", { "Rótulo": "BP\u0000", Horario: null })]);
  const r = await llamar(); assert.equal(r.st, 200, JSON.stringify(r.j)); assert.equal(await precio(), 1.1);
  assert.deepEqual((await base.admin("select gasolinera_id i, precio::text p from precios_actuales where combustible_id = 'g95' order by 1")).rows, [{ i: "1", p: "1.100" }, { i: "2", p: "1.500" }, { i: "5", p: "1.300" }]);
  respuesta = lista([1, 2, 3, 4, 5].map((i) => cruda(i, "0,900")), madrid(Date.now()).replace(/\/20(\d\d) /, "/00$1 ")); const m = await llamar(); assert.equal(m.st, 502); assert.match(m.j.error, /fecha válida/); assert.equal(await precio(), 1.1);
});
test("se publica pero la respuesta se pierde: se da por buena y sin error en el registro", async () => {
  const errores = async () => Number((await base.admin("select count(*) from importaciones where error is not null")).rows[0].count), antes = await errores();
  sb.estado.trasEjecutar = (_, r) => r.endsWith("/publicar_importacion"); respuesta = lista([1, 2, 3, 4, 5].map((i) => cruda(i, "1,050"))); let r; try { r = await llamar(); } finally { sb.estado.trasEjecutar = null; }
  assert.equal(r.st, 200, JSON.stringify(r.j)); assert.equal(r.j.estaciones, 5); assert.equal(await precio(), 1.05); assert.equal(await errores(), antes);
});
test("la publicación no llega a hacerse y antes hubo otra con la misma fecha: no se da por buena la de antes", async () => {
  const cuenta = async () => (await base.admin("select count(*) filter (where error is null)::int bien, count(*) filter (where error is not null)::int mal from importaciones")).rows[0], fecha = madrid(Date.now() - 1000), l = (p) => lista([1, 2, 3, 4, 5].map((i) => cruda(i, p)), fecha);
  respuesta = l("1,045"); assert.equal((await llamar()).st, 200); const antes = await cuenta();
  sb.estado.cortar = (r) => r.endsWith("/publicar_importacion"); respuesta = l("1,044"); let r; try { r = await llamar(); } finally { sb.estado.cortar = null; }
  assert.notEqual(r.st, 200, "no se ha publicado nada: " + JSON.stringify(r.j)); assert.equal(await precio(), 1.045); assert.deepEqual(await cuenta(), { bien: antes.bien, mal: antes.mal + 1 }, "queda apuntado");
});
test("tres ejecuciones a la vez: acaban bien y los precios son de una sola lista", async () => {
  respuesta = lista([1, 2, 3, 4, 5].map((i) => cruda(i, "1,040"))); const r = await Promise.all([llamar(), llamar(), llamar()]);
  assert.deepEqual(r.map((x) => x.st), [200, 200, 200], JSON.stringify(r)); assert.equal(await precio(), 1.04); assert.equal(Number((await base.admin("select count(distinct fecha_ministerio) from precios_actuales")).rows[0].count), 1);
});
