// Lo que solo se puede probar con varias conexiones a la vez: hace falta un PostgreSQL de verdad.
//   PG_PRUEBAS=postgres://usuario:clave@localhost:5432/postgres npm run test:postgres
// Sin PG_PRUEBAS sale como NO EJECUTADA, nunca como aprobada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearBase, estacion, REAL } from "../ayuda/base.mjs";

const skip = !REAL && "NO EJECUTADA: falta PG_PRUEBAS (un servidor PostgreSQL desechable)";
const lista = (n, p) => Array.from({ length: n }, (_, i) => estacion(i + 1, { g95: p, diesel: p }));
const foto = async (b) => (await b.admin("select precio::text p, count(*)::int n, count(distinct fecha_ministerio)::int f from precios_actuales group by 1 order by 1")).rows;
const solo = (p, n = 40) => [{ p, n, f: 1 }];
const publicar = (b, id) => b.servidor("select publicar_importacion($1) r", [id]);
/** Publica en una transacción que se queda abierta hasta llamar a soltar(). */
async function retener(b, id) {
  let soltar, listo; const puerta = new Promise((ok) => (soltar = ok)), hecho = new Promise((ok) => (listo = ok));
  const fin = b.pg.transaction(async (tx) => { await tx.exec("set local role service_role"); await tx.query("select publicar_importacion($1)", [id]); listo(); await puerta; });
  await Promise.race([hecho, fin]); return { soltar, fin };
}
/** Espera a que esa conexión esté bloqueada de verdad por otra (no vale una pausa a ojo). */
async function bloqueada(b, otra) {
  for (let i = 0; i < 200; i++) { if ((await b.admin("select cardinality(pg_blocking_pids($1)) n", [otra.pg.pid])).rows[0].n) return; await new Promise((r) => setTimeout(r, 25)); }
  assert.fail("la segunda publicación no ha esperado a la primera");
}
const preparar = async () => { const b = await crearBase(); await b.importar(lista(20, 1.5), "now() - interval '3 hours'"); return [b, await b.otra(), await b.otra()]; };

test("dos a la vez, primero la nueva: la vieja espera y se rechaza", { skip }, async () => {
  const [b, c1, c2] = await preparar(), vieja = await b.preparar(lista(20, 1.4), "now() - interval '2 hours'", 5), nueva = await b.preparar(lista(20, 1.3), "now() - interval '1 hour'", 5);
  const t = await retener(c1, nueva); assert.deepEqual(await foto(b), solo("1.500"), "sin confirmar, los demás siguen viendo la anterior entera");
  const v = publicar(c2, vieja).then(() => "publicada", (e) => e.message); await bloqueada(b, c2); t.soltar(); await t.fin;
  assert.match(await v, /DATOS_ANTIGUOS/); assert.deepEqual(await foto(b), solo("1.300"));
});
test("dos a la vez, primero la vieja: gana la nueva", { skip }, async () => {
  const [b, c1, c2] = await preparar(), vieja = await b.preparar(lista(20, 1.4), "now() - interval '2 hours'", 5), nueva = await b.preparar(lista(20, 1.3), "now() - interval '1 hour'", 5);
  const t = await retener(c1, vieja), n = publicar(c2, nueva); await bloqueada(b, c2); t.soltar(); await t.fin; await n;
  assert.deepEqual(await foto(b), solo("1.300"));
});
test("la misma importación publicada dos veces a la vez: una sola vale", { skip }, async () => {
  const [b, c1, c2] = await preparar(), id = await b.preparar(lista(20, 1.3), "now()", 5);
  const r = await Promise.allSettled([publicar(c1, id), publicar(c2, id)]); assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.match(r.find((x) => x.reason).reason.message, /DESCONOCIDA/); assert.deepEqual(await foto(b), solo("1.300"));
});
test("la conexión se corta a mitad de publicar: precios intactos y se puede repetir", { skip }, async () => {
  const [b, c1, c2] = await preparar(), id = await b.preparar(lista(20, 1.3), "now()", 5), t = await retener(c1, id), roto = t.fin.catch(() => "cortada");
  await b.admin("select pg_terminate_backend($1)", [c1.pg.pid]); t.soltar(); assert.equal(await roto, "cortada");
  assert.deepEqual(await foto(b), solo("1.500")); await publicar(c2, id); assert.deepEqual(await foto(b), solo("1.300"));
});
test("no se publica con un lote a medio llegar", { skip }, async () => {
  const [b, c1, c2] = await preparar(), l = lista(20, 1.3), id = (await b.servidor("select iniciar_importacion(now(), 2, 20, 40) id")).rows[0].id, cargar = "select cargar_lote($1, $2, $3)";
  await b.servidor(cargar, [id, 1, JSON.stringify(l.slice(0, 10))]);
  let soltar, listo; const puerta = new Promise((ok) => (soltar = ok)), hecho = new Promise((ok) => (listo = ok));
  const carga = c1.pg.transaction(async (tx) => { await tx.query(cargar, [id, 2, JSON.stringify(l.slice(10))]); listo(); await puerta; }); await hecho;
  const p = publicar(c2, id); await bloqueada(b, c2); soltar(); await carga; await p; assert.deepEqual(await foto(b), solo("1.300"));
});
test("doce importaciones en carrera y desordenadas: queda la más reciente, entera", { skip }, async () => {
  const [b, ...c] = await preparar(); while (c.length < 6) c.push(await b.otra());
  const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => b.preparar(lista(20, 1.31 + i / 100), `now() - interval '${100 - i * 5} minutes'`, 5)));
  const orden = [3, 11, 0, 7, 5, 10, 1, 9, 2, 8, 4, 6], r = await Promise.allSettled(orden.map((n, i) => publicar(c[i % c.length], ids[n])));
  for (const x of r) if (x.reason) assert.match(x.reason.message, /DATOS_ANTIGUOS/);
  assert.equal(r[orden.indexOf(11)].status, "fulfilled"); assert.deepEqual(await foto(b), solo("1.420"));
});
test("límites de cuenta con peticiones simultáneas", { skip }, async () => {
  const [b, ...c] = await preparar(), u = await b.usuario("carrera@prueba.test"); while (c.length < 6) c.push(await b.otra());
  const r = await Promise.allSettled(Array.from({ length: 18 }, (_, i) => c[i % 6].user(u, "insert into favoritos (gasolinera_id) values ($1)", [String(i + 1)])));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 10); for (const x of r) if (x.reason) assert.match(x.reason.message, /LIMITE_PLAN/);
});
const conexiones = async (b, n) => Promise.all(Array.from({ length: n }, () => b.otra()));
test("tope de repostajes con peticiones simultáneas (antes se podía saltar)", { skip }, async () => {
  for (const auditoria of [false, true]) {
    const b = await crearBase({ auditoria }), c = await conexiones(b, 8), u = await b.usuario("r@prueba.test");
    await b.admin("alter table repostajes disable trigger user"); await b.admin("insert into repostajes (usuario_id, combustible_id, litros, precio_litro, importe_total) select $1, 'g95', 10, 1.5, 15 from generate_series(1, 4999)", [u]); await b.admin("alter table repostajes enable trigger user");
    // todas abren la transacción e insertan antes de que ninguna confirme
    const r = await Promise.allSettled(c.map((x) => x.pg.transaction(async (tx) => { await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [u]); await tx.exec("set local role authenticated"); await tx.query("insert into repostajes (combustible_id, litros, precio_litro, importe_total) values ('g95', 10, 1.5, 15)"); await new Promise((ok) => setTimeout(ok, 150)); })));
    const n = (await b.admin("select count(*)::int n from repostajes")).rows[0].n; if (auditoria) { assert.equal(n, 5000); assert.equal(r.filter((x) => x.status === "fulfilled").length, 1); } else assert.ok(n > 5000, "así fallaba antes");
  }
});
test("tres reportes simultáneos ocultan la opinión (antes podía seguir publicada)", { skip }, async () => {
  for (const auditoria of [false, true]) {
    const b = await crearBase({ auditoria }), c = await conexiones(b, 3), autor = await b.usuario("autor@prueba.test"); await b.importar(lista(2, 1.5));
    const o = (await b.user(autor, "insert into opiniones (gasolinera_id, valoracion, comentario) values ('1', 1, 'un comentario cualquiera') returning id")).rows[0].id, quien = []; for (let i = 0; i < 3; i++) quien.push(await b.usuario(`q${i}@prueba.test`));
    await Promise.all(c.map((x, i) => x.pg.transaction(async (tx) => { await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [quien[i]]); await tx.exec("set local role authenticated"); await tx.query("insert into reportes_opinion (opinion_id, motivo) values ($1, 'spam')", [o]); await new Promise((ok) => setTimeout(ok, 200)); })));
    assert.equal((await b.admin("select estado from opiniones")).rows[0].estado, auditoria ? "pendiente" : "publicada", auditoria ? "" : "así fallaba antes");
  }
});
test("el turno de avisos lo coge una sola de muchas ejecuciones simultáneas", { skip }, async () => {
  const b = await crearBase(), c = await conexiones(b, 8), r = await Promise.all(c.map((x) => x.servidor("select tomar_turno('avisos', 60) t"))); assert.equal(r.filter((x) => x.rows[0].t).length, 1);
});
test("dos ejecuciones reservan a la vez: solo la dueña del turno, y ningún aviso se reserva dos veces", { skip }, async () => {
  const b = await crearBase(), c = await conexiones(b, 6), u = await b.usuario("a@prueba.test"); await b.importar(lista(2, 1.4));
  await b.admin("insert into alertas (usuario_id, tipo, gasolinera_id, combustible_id, precio_objetivo) values ($1, 'gasolinera', '1', 'g95', 1.5)", [u]); const id = (await b.admin("select id from alertas")).rows[0].id, pedir = JSON.stringify([{ alerta_id: id, precio: 1.4 }]);
  const viejo = (await b.servidor("select tomar_turno('avisos', 60) t")).rows[0].t; await b.admin("update turnos set hasta = clock_timestamp() - interval '1 second'");
  // el turno acaba de caducar: a la vez lo renueva y reserva quien lo tenía (tres veces) y lo piden otros tres
  const r = await Promise.allSettled(c.map((x, i) => (i % 2 ? x.servidor("select tomar_turno('avisos', 60) r") : x.servidor("select reservar_avisos($1, $2, 60) r", [viejo, pedir]))));
  assert.ok(r.every((y, i) => (i % 2 ? y.status === "fulfilled" : /TURNO_PERDIDO/.test(y.reason?.message)))); const nuevos = r.filter((y) => y.value?.rows[0].r); assert.equal(nuevos.length, 1);
  assert.equal((await b.admin("select count(*)::int n from avisos_en_curso")).rows[0].n, 0); assert.deepEqual((await b.servidor("select reservar_avisos($1, $2, 60) r", [nuevos[0].value.rows[0].r, pedir])).rows[0].r, [id]);
});
test("un turno que caduca mientras la consulta espera un bloqueo se da por perdido", { skip }, async () => {
  const b = await crearBase(), [c1, c2] = await conexiones(b, 2), t = (await b.servidor("select tomar_turno('avisos', 1) t")).rows[0].t;
  let soltar, listo; const puerta = new Promise((ok) => (soltar = ok)), hecho = new Promise((ok) => (listo = ok));
  const traba = c1.pg.transaction(async (tx) => { await tx.query("select 1 from turnos for update"); listo(); await puerta; }); await hecho;
  const r = c2.servidor("select renovar_turno('avisos', $1, 60) r", [t]); await bloqueada(b, c2); await b.admin("select pg_sleep(1.1)"); soltar(); await traba; assert.equal((await r).rows[0].r, false);
});
