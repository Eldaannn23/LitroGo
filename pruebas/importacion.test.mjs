// publicar_importacion(): o se publica exactamente lo anunciado o no cambia nada.
// Con PG_PRUEBAS se ejecuta además contra un PostgreSQL de verdad.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { crearBase, estacion } from "./ayuda/base.mjs";

let x, antes;
const lista = (n, p) => Array.from({ length: n }, (_, i) => estacion(i + 1, { g95: p, diesel: p }));
const todo = async () => JSON.stringify([
  (await x.admin("select gasolinera_id, combustible_id, precio::text, fecha_ministerio::text from precios_actuales order by 1, 2")).rows,
  (await x.admin("select id, rotulo, activa, actualizado_en::text from gasolineras order by 1")).rows,
  (await x.admin("select count(*)::int n from historial_precios")).rows, (await x.admin("select count(*)::int n from importaciones")).rows]);
const abrir = async (lotes = 3, est = 6, precios = est * 2, fecha = "now()") => (await x.servidor(`select iniciar_importacion(${fecha}, $1, $2, $3) id`, [lotes, est, precios])).rows[0].id;
const cargar = (id, k, l = lista(6, 1.3).slice((k - 1) * 2, k * 2)) => x.servidor("select cargar_lote($1, $2, $3)", [id, k, JSON.stringify(l)]);
const publicar = (id) => x.servidor("select publicar_importacion($1) r", [id]);
/** Tiene que fallar por ese motivo y dejar precios, fichas, historial y registro como estaban. */
const falla = async (q, motivo, caso) => { await assert.rejects(q, motivo, caso); assert.equal(await todo(), antes, `${caso}: ha cambiado algo`); };

before(async () => { x = await crearBase(); await x.importar(lista(6, 1.5), "now() - interval '1 hour'", 2); antes = await todo(); });
beforeEach(async () => assert.equal(await todo(), antes));

test("falta un lote, sea cual sea", async () => {
  for (const [llegan, faltan] of [[[], "1, 2, 3"], [[1], "2, 3"], [[1, 2], "3"], [[1, 3], "2"], [[2, 3], "1"]]) {
    const id = await abrir(); for (const k of llegan) await cargar(id, k);
    await falla(publicar(id), new RegExp(`IMPORTACION_INCOMPLETA: de 3 lotes faltan \\[${faltan}\\]`), "llegan " + llegan);
  }
});
test("números fuera de rango: no se admiten al cargar ni, si estuvieran, al publicar", async () => {
  const id = await abrir(2, 4);
  for (const k of [0, -1, 3, 500, null]) await falla(cargar(id, k, lista(2, 1.3)), /LOTE_FUERA_DE_RANGO/, "lote " + k);
  // 1 y 3 de 2: el número de lotes cuadra, pero no son 1..2 (así se publicaba antes)
  await cargar(id, 1); await x.admin("insert into importaciones_lotes values ($1, 3, $2)", [id, JSON.stringify(lista(4, 1.3).slice(2))]);
  await falla(publicar(id), /faltan \[2\] y sobran \[3\]/, "1 y 3 de 2");
});
test("lote repetido: el mismo no hace nada; con otro contenido se rechaza y se queda el primero", async () => {
  const id = await abrir(); await cargar(id, 1); await cargar(id, 1);
  await falla(cargar(id, 1, lista(2, 0.9)), /LOTE_REPETIDO/, "otro contenido");
  assert.equal((await x.admin("select datos->0->'precios'->>'g95' p from importaciones_lotes where importacion_id = $1", [id])).rows[0].p, "1.3");
});
test("lotes vacíos, que no son una lista o de una importación que no existe", async () => {
  const id = await abrir();
  await falla(cargar(id, 1, []), /LOTE_NO_VALIDO/, "vacío"); await falla(cargar(id, 1, { a: 1 }), /LOTE_NO_VALIDO/, "objeto"); await falla(cargar(id, 1, null), /LOTE_NO_VALIDO/, "null");
  await falla(cargar("00000000-0000-4000-8000-000000000000", 1), /IMPORTACION_DESCONOCIDA/, "desconocida"); await falla(publicar("00000000-0000-4000-8000-000000000000"), /IMPORTACION_DESCONOCIDA/, "desconocida");
});
test("las estaciones y los precios no son los anunciados", async () => {
  const con = async (est, precios, l3) => { const id = await abrir(3, est, precios); await cargar(id, 1); await cargar(id, 2); await cargar(id, 3, l3); return publicar(id); };
  const [e5, e6] = lista(6, 1.3).slice(4);
  await falla(con(6, 12, [e5]), /INCOHERENTE.*5 filas/, "una estación menos"); await falla(con(5, 12, [e5, e6]), /INCOHERENTE.*6 filas/, "una de más");
  await falla(con(6, 12, [e5, e5]), /INCOHERENTE.*5 estaciones distintas/, "repetida en el lote"); await falla(con(6, 12, [e5, estacion(1, e5.precios)]), /INCOHERENTE.*5 estaciones distintas/, "repetida de otro lote");
  await falla(con(6, 11, [e5, e6]), /INCOHERENTE/, "un precio de más"); await falla(con(6, 12, [e5, estacion(6, { g95: 1.3 })]), /INCOHERENTE.*11 precios/, "un precio de menos");
});
test("anuncios sin sentido: sin precios, sin lotes, más lotes que estaciones", async () => {
  for (const a of [[1, 6, 0], [0, 6, 12], [501, 600, 600], [3, 2, 4], [1, 0, 1], [null, 6, 12]]) await falla(abrir(...a), /IMPORTACION_NO_VALIDA/, String(a));
  await falla(x.servidor("select iniciar_importacion(now(), 1, 6)"), /does not exist/, "la versión antigua ya no está");
});
test("un dato imposible en el último lote deshace también lo de los primeros", async () => {
  for (const [mala, motivo] of [[estacion(6, { g95: 1.3, diesel: 1.3 }, { lat: 80 }), /check constraint/], [estacion(6, { g95: 1.3, diesel: 99 }), /overflow|check constraint/], [estacion(6, { g95: 1.3, inventado: 1.3 }), /foreign key/], [estacion("6x", { g95: 1.3, diesel: 1.3 }, { lat: 40.4 }), /check constraint/]]) {
    const id = await abrir(); await cargar(id, 1); await cargar(id, 2); await cargar(id, 3, [estacion(5, { g95: 1.3, diesel: 1.3 }), mala]); await falla(publicar(id), motivo, JSON.stringify(mala.precios));
  }
});
test("fechas: vacía, futura, de hace más de un día o anterior a lo publicado", async () => {
  for (const f of ["null", "now() + interval '11 minutes'", "now() - interval '26 hours'", "'2020-01-01'"]) await falla(abrir(3, 6, 12, f), /FECHA_NO_VALIDA/, f);
  await falla(abrir(3, 6, 12, "now() - interval '2 hours'"), /DATOS_ANTIGUOS/, "anterior");
});
test("descartar no toca lo publicado, y una importación abandonada no estorba a la siguiente", async () => {
  const id = await abrir(); await cargar(id, 1); await x.servidor("select descartar_importacion($1)", [id]); await falla(cargar(id, 2), /DESCONOCIDA/, "ya descartada");
  await x.admin("update importaciones_en_curso set creado_en = now() - interval '2 hours'"); const otra = await abrir();
  assert.deepEqual((await x.admin("select id from importaciones_en_curso")).rows, [{ id: otra }], "se limpian los restos");
  // y quedan apuntados en el registro; se quitan de aquí para que las demás pruebas partan de lo mismo
  assert.ok((await x.admin("delete from importaciones where error like 'ABANDONADA: %' returning id")).rows.length > 0); await x.servidor("select descartar_importacion($1)", [otra]);
});
test("los lotes pueden llegar desordenados; al publicar todo cambia a la vez y no quedan restos", async () => {
  const y = await crearBase(); const vieja = await y.preparar(lista(6, 1.4), "now() - interval '30 minutes'", 2), nueva = await y.preparar(lista(6, 1.3).toReversed(), "now()", 4);
  await y.servidor("select publicar_importacion($1)", [nueva]);
  await assert.rejects(y.servidor("select publicar_importacion($1)", [vieja]), /DATOS_ANTIGUOS/, "empezó antes y termina después: no pisa a la nueva");
  assert.deepEqual((await y.admin("select precio::text p, count(*)::int n, count(distinct fecha_ministerio)::int f from precios_actuales group by 1")).rows, [{ p: "1.300", n: 12, f: 1 }]);
  assert.equal((await y.admin("select count(*)::int n from importaciones_lotes where importacion_id = $1", [nueva])).rows[0].n, 0);
});
test("misma fecha con un precio menos: no se queda el de antes", async () => {
  const y = await crearBase(), f = `'${new Date(Date.now() - 60000).toISOString()}'`; await y.importar(lista(6, 1.5), f);
  await y.importar([...lista(5, 1.5), estacion(6, { g95: 1.5 })], f); assert.equal((await y.admin("select count(*)::int n from precios_actuales")).rows[0].n, 11);
});
