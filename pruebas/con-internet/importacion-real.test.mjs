// Importa la lista REAL del Ministerio con la función REAL (Deno). La base es PGlite o, con PG_PRUEBAS, un PostgreSQL: no es Supabase.
// Si el Ministerio no responde, todo sale OMITIDO (NO COMPROBADA). Si responde, cualquier diferencia es un fallo.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { crearBase, REAL } from "../ayuda/base.mjs";
import { crearServidor } from "../ayuda/servidor.mjs";
import { arrancarFuncion, madrid } from "../ayuda/funcion.mjs";
import { pedir, prueba } from "../ayuda/externo.mjs";
import "../../js/calculos.js";

const C = globalThis.LitroCalc, URL_ = "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/";
let base, sb, fn, bajada; const vivo = setInterval(() => {}, 1000); // con PG_PRUEBAS las conexiones no mantienen vivo el proceso
const env = { MIN_ESTACIONES: "8000", LOTE: "2000" };
const real = async () => (await (bajada ??= pedir(URL_))).j;   // se descarga una vez; si no responde, se omiten todas
const uno = async (q, b = base) => (await b.admin(q)).rows[0];
const foto = () => uno(`select (select md5(string_agg(p::text, ',' order by gasolinera_id, combustible_id)) from precios_actuales p) precios, (select md5(string_agg(g::text, ',' order by id)) from gasolineras g) fichas,
  (select count(*)::int from precios_actuales) n, (select count(distinct fecha_ministerio)::int from precios_actuales) fechas, (select count(*)::int from historial_precios) historial`);
/** Lo publicado es, precio a precio, lo que entiende js/calculos.js (el código de la web, que es otro) de la misma lista. */
async function igualQueLaWeb(lista) {
  const enBase = (id) => ({ dieselp: "diesel_premium" })[id] || id;   // la misma traducción que js/nube.js
  const ids = C.COMBUSTIBLES.map((c) => c.id), debe = new Map();
  for (const e of C.leerListado(lista, 8000).estaciones) for (const id of ids) if (e.precios[id]) debe.set(e.id + " " + enBase(id), e.precios[id].toFixed(3));
  const hay = new Map((await base.admin("select gasolinera_id || ' ' || combustible_id k, precio::text p from precios_actuales where combustible_id = any($1)", [ids.map(enBase)])).rows.map((x) => [x.k, x.p]));
  assert.ok(debe.size > 20000, "pocos precios para comparar: " + debe.size);
  return { total: debe.size, distintos: [...new Set([...debe.keys(), ...hay.keys()])].filter((k) => debe.get(k) !== hay.get(k)) };
}
before(async () => { base = await crearBase(); sb = await crearServidor(base); });
after(() => { clearInterval(vivo); fn?.cerrar(); sb?.cerrar(); });

prueba("la función descarga del Ministerio de verdad y publica todas las gasolineras", async () => {
  const j = await real(); fn = await arrancarFuncion(sb, { puerto: 8795, red: ",energia.serviciosmin.gob.es", env: { ...env, MINISTERIO_API: URL_ } });
  const r = await fn.llamar(); fn.cerrar(); fn = null;
  if (r.st === 502) await pedir(URL_);   // no ha podido descargar: solo se omite si el Ministerio tampoco responde ahora a esta prueba
  assert.equal(r.st, 200, JSON.stringify(r.j)); assert.ok(r.j.estaciones > 10000 && r.j.precios > 25000, JSON.stringify(r.j)); assert.ok(r.j.descartadas < 50);
  const f = await foto(); assert.equal(f.n, r.j.precios); assert.equal(f.fechas, 1); console.log("   " + JSON.stringify(r.j));
  const c = await igualQueLaWeb(j); assert.ok(c.distintos.length < c.total * 0.02, `${c.distintos.length} de ${c.total} distintos (alguno puede cambiar entre las dos descargas)`);
});
prueba("todos los precios cambiados y tres ejecuciones a la vez; después, listas cortadas y fallos a medias, también de PostgreSQL", async () => {
  const j = await real(); fn = await arrancarFuncion(sb, { puerto: 8796, env });
  const mas = (l, n) => l.map((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, /^Precio/.test(k) && v ? (Number(v.replace(",", ".")) + n).toFixed(3).replace(".", ",") : v])));
  const l = mas(j.ListaEESSPrecio, 0.001), pon = (x) => (fn.respuesta = { ...j, Fecha: madrid(Date.now()), ListaEESSPrecio: x });
  // mientras se publica, otra conexión solo puede ver la lista de antes o la de después, nunca una mezcla
  const suma = "select count(*)::int n, count(distinct fecha_ministerio)::int fechas, sum(precio)::text suma from precios_actuales"; let leer = true; const vistas = new Set(), otra = REAL && await base.otra();
  const lector = (async () => { while (otra && leer) vistas.add(JSON.stringify(await uno(suma, otra))); })();
  const previa = JSON.stringify(await uno(suma)); pon(l);
  const r = await Promise.all([fn.llamar(), fn.llamar(), fn.llamar()]); leer = false; await lector;
  assert.deepEqual(r.map((x) => x.st), [200, 200, 200], JSON.stringify(r)); const antes = await foto(); assert.equal(antes.fechas, 1);
  for (const v of vistas) assert.ok(v === previa || v === JSON.stringify(await uno(suma)), "se ha visto una importación a medias: " + v); if (otra) assert.ok(vistas.size > 0);
  assert.deepEqual((await igualQueLaWeb(fn.respuesta)).distintos.slice(0, 5), [], "todos los precios, uno a uno");
  const falla = async (que, motivo) => { const x = await fn.llamar(); assert.notEqual(x.st, 200, que); if (motivo) assert.match(x.j.error, motivo); assert.deepEqual(await foto(), antes, que); assert.match((await uno("select error from importaciones order by id desc limit 1")).error, motivo || /./, "queda apuntado"); };
  pon(l.slice(0, 5700)); await falla("media lista", /incompleta/); pon(l.slice(0, Math.floor(l.length * 0.85))); await falla("el 85 %", /LISTA_CORTA/);
  let k = 0; pon(l); sb.estado.fallar = (u) => u.endsWith("/cargar_lote") && ++k >= 4; await falla("se corta en el cuarto lote"); sb.estado.fallar = null;
  // PostgreSQL falla cuando ya ha escrito miles de precios nuevos: no puede quedar ninguno, ni en el historial
  const nueva = mas(l, 0.002).map((e) => ({ ...e, "Rótulo": "OTRA" })); pon(nueva);
  await base.admin("create sequence public.van"); await base.admin("create function public.reventar() returns trigger language plpgsql security definer as $$ begin if nextval('public.van') = 9000 then raise exception 'fallo provocado en PostgreSQL'; end if; return new; end $$");
  await base.admin("create trigger reventar before insert or update on precios_actuales for each row execute function public.reventar()");
  await falla("PostgreSQL falla a mitad de la publicación", /fallo provocado en PostgreSQL/); assert.ok(Number((await uno("select last_value v from van")).v) >= 9000, "había escrito miles");
  await base.admin("drop trigger reventar on precios_actuales"); pon(nueva);
  assert.equal((await fn.llamar()).st, 200, "y la siguiente se recupera sola"); assert.deepEqual((await igualQueLaWeb(fn.respuesta)).distintos.slice(0, 5), []);
  assert.equal((await uno("select count(*)::int n from importaciones_en_curso")).n, 0, "no quedan restos");
});
