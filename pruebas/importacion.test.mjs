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
/** Los dos primeros lotes son buenos; el tercero lleva la ficha 5, buena, y esta. El anuncio cuadra: lo que falla es el dato. */
const conMala = async (mala, precios = 10 + Object.keys(mala?.precios || {}).length) => { const id = await abrir(3, 6, precios); await cargar(id, 1); await cargar(id, 2); await cargar(id, 3, [estacion(5, { g95: 1.3, diesel: 1.3 }), mala]); return publicar(id); };
test("combustibles que no están en el catálogo: se rechaza todo y se dice cuál", async () => {
  for (const c of ["inventado", "G95", "g95 ", ""]) await falla(conMala(estacion(6, { g95: 1.3, [c]: 1.3 })), new RegExp("COMBUSTIBLE_DESCONOCIDO: " + c), JSON.stringify(c));
});
test("precios nulos, que no son números o fuera de rango: se rechaza todo y se dice cuál", async () => {
  for (const p of [null, "1.3", "1,3", "", "NaN", true, [], {}, 0, -1.3, 0.2, 0.2004, 9.999, 9.9986, 99, 1e30]) await falla(conMala(estacion(6, { g95: 1.3, diesel: p })), /PRECIO_NO_VALIDO: gasolinera 6, diesel: /, JSON.stringify(p));
  await falla(conMala(estacion(6, { g95: 1.3, hidrogeno: 50 })), /PRECIO_NO_VALIDO: gasolinera 6, hidrogeno/, "hidrógeno a 50");
});
test("fichas sin identificador, sin coordenadas o sin lista de precios: se rechaza todo", async () => {
  const buena = estacion(6, { g95: 1.3, diesel: 1.3 }), sin = (k) => { const e = { ...buena }; delete e[k]; return e; };
  for (const m of [null, "x", 6, [], {}, { ...buena, id: "6x" }, { ...buena, id: 6 }, { ...buena, id: null }, sin("id"), { ...buena, lat: 80 }, { ...buena, lat: "40.4" }, { ...buena, lon: null }, sin("lon"), sin("precios"), { ...buena, precios: null }, { ...buena, precios: [1.3] }, { ...buena, precios: "1.3" }])
    await falla(conMala(m, 12), /ESTACION_NO_VALIDA: lote 3, puesto 2/, JSON.stringify(m));
});
test("un combustible repetido dentro de la misma ficha no cuadra con lo anunciado", async () => {
  const id = await abrir(1, 1, 2); await x.servidor(`select cargar_lote($1, 1, '[{"id":"1","lat":40.4,"lon":-3.7,"precios":{"g95":1.3,"g95":1.4}}]')`, [id]);
  await falla(publicar(id), /INCOHERENTE.*2 precios; han llegado .* y 1 precios/, "g95 dos veces");
});
test("un fallo ya empezada la escritura (en cualquiera de sus pasos) deja los precios, el historial y las fichas como estaban", async () => {
  for (const [tabla, cuando] of [["gasolineras", "update"], ["precios_actuales", "update"], ["historial_precios", "insert"], ["importaciones", "insert"], ["importaciones_en_curso", "delete"]]) {
    await x.admin("create or replace function public.romper() returns trigger language plpgsql as $$ begin raise exception 'ROTO en %', tg_table_name; end $$");
    const id = await abrir(); for (const k of [1, 2, 3]) await cargar(id, k);
    await x.admin(`create trigger romper after ${cuando} on public.${tabla} for each statement execute function public.romper()`);
    try { await falla(publicar(id), new RegExp("ROTO en " + tabla), tabla); } finally { await x.admin(`drop trigger romper on public.${tabla}`); }
  }
});
test("llega exactamente lo anunciado: se publica, y cada precio es el recibido", async () => {
  const y = await crearBase(), l = [estacion(1, { g95: 1.459, diesel: 1.3 }), estacion(2, { hidrogeno: 19.99 }), estacion(3, {})]; await y.importar([1, 2, 3].map((i) => estacion(i, { g95: 1.5 })), "now() - interval '1 hour'");
  assert.deepEqual(await y.importar(l, "now()", 2), { estaciones: 3, precios: 3, cambios: 3, retiradas: 0 });
  assert.deepEqual((await y.admin("select gasolinera_id i, combustible_id c, precio::text p from precios_actuales order by 1, 2")).rows, [{ i: "1", c: "diesel", p: "1.300" }, { i: "1", c: "g95", p: "1.459" }, { i: "2", c: "hidrogeno", p: "19.990" }]);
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
