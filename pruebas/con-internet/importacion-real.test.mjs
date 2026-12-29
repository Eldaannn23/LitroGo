// Importa la lista REAL del Ministerio con la función REAL (Deno). La base es PGlite o, con PG_PRUEBAS, un PostgreSQL: no es Supabase.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { crearBase } from "../ayuda/base.mjs";
import { crearServidor } from "../ayuda/servidor.mjs";
import { arrancarFuncion, madrid } from "../ayuda/funcion.mjs";

const URL_ = "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/";
let base, sb, fn, j; const vivo = setInterval(() => {}, 1000); // con PG_PRUEBAS las conexiones no mantienen vivo el proceso
const env = { MIN_ESTACIONES: "8000", LOTE: "2000" };
const uno = async (q) => (await base.admin(q)).rows[0];
const foto = () => uno("select md5(string_agg(gasolinera_id || combustible_id || precio::text || fecha_ministerio::text, ',' order by gasolinera_id, combustible_id)) h, count(*)::int n, count(distinct fecha_ministerio)::int fechas from precios_actuales");
before(async () => { base = await crearBase(); sb = await crearServidor(base); 
  // sin la lista real no hay nada que comprobar: es un fallo de la prueba, y dice de quién es
  try { j = await (await fetch(URL_, { signal: AbortSignal.timeout(60000) })).json(); } catch (e) { throw new Error(`NO COMPROBADA: el Ministerio no responde desde este equipo (${e.cause?.code || e.message}). No dice nada del código de LitroGo.`); } });
after(() => { clearInterval(vivo); fn?.cerrar(); sb?.cerrar(); });

test("la función descarga del Ministerio de verdad y publica todas las gasolineras", async () => {
  fn = await arrancarFuncion(sb, { puerto: 8795, red: ",energia.serviciosmin.gob.es", env: { ...env, MINISTERIO_API: URL_ } });
  const r = await fn.llamar(); fn.cerrar(); fn = null; assert.equal(r.st, 200, JSON.stringify(r.j)); assert.ok(r.j.estaciones > 10000 && r.j.precios > 25000, JSON.stringify(r.j)); assert.ok(r.j.descartadas < 50);
  const f = await foto(); assert.equal(f.n, r.j.precios); assert.equal(f.fechas, 1); console.log("   " + JSON.stringify(r.j));
  // uno a uno contra la lista original
  const m = new Map(j.ListaEESSPrecio.map((e) => [e.IDEESS, e["Precio Gasoleo A"]])), d = (await base.admin("select gasolinera_id i, precio::text p from precios_actuales where combustible_id = 'diesel'")).rows;
  const iguales = d.filter((x) => m.get(x.i)?.replace(",", ".") === x.p).length; assert.ok(iguales > d.length * 0.98, `${iguales} de ${d.length} iguales (alguno puede cambiar entre las dos descargas)`);
});
test("todos los precios cambiados y tres ejecuciones a la vez; después, listas cortadas y un fallo a medias", async () => {
  fn = await arrancarFuncion(sb, { puerto: 8796, env });
  const l = j.ListaEESSPrecio.map((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, /^Precio/.test(k) && v ? (Number(v.replace(",", ".")) + 0.001).toFixed(3).replace(".", ",") : v])));
  const pon = (x) => (fn.respuesta = { ...j, Fecha: madrid(Date.now()), ListaEESSPrecio: x }); pon(l);
  const r = await Promise.all([fn.llamar(), fn.llamar(), fn.llamar()]); assert.deepEqual(r.map((x) => x.st), [200, 200, 200], JSON.stringify(r)); const antes = await foto(); assert.equal(antes.fechas, 1);
  const falla = async (que) => { assert.notEqual((await fn.llamar()).st, 200, que); assert.deepEqual(await foto(), antes, que); };
  pon(l.slice(0, 5700)); await falla("media lista"); pon(l.slice(0, Math.floor(l.length * 0.85))); await falla("el 85 %");
  let k = 0; pon(l); sb.estado.fallar = (u) => u.endsWith("/cargar_lote") && ++k >= 4; await falla("se corta en el cuarto lote"); sb.estado.fallar = null; assert.equal((await fn.llamar()).st, 200, "y la siguiente se recupera sola");
});
