// Pruebas de base de datos y seguridad sobre un PostgreSQL real, con usuarios distintos.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crearBase, estacion, MIGRACIONES, REAL } from "./ayuda/base.mjs";

let b, ana, beto, carla, dani;
const cuenta = async (sql, p) => Number((await b.admin(sql, p)).rows[0].count);
const importar = (lista, fecha = "now()") => b.importar(lista, fecha);
const opinar = (u, g, t = "Un comentario suficientemente largo", n = 4) =>
  b.user(u, "insert into opiniones (gasolinera_id, valoracion, comentario) values ($1, $2, $3) returning id", [String(g), n, t]);

before(async () => {
  b = await crearBase();
  await importar(Array.from({ length: 12 }, (_, i) => estacion(i + 1)));
  [ana, beto, carla, dani] = await Promise.all(["ana", "beto", "carla", "dani"].map((n) => b.usuario(n + "@prueba.test")));
});

test("permisos EXECUTE de todas las funciones de public", async () => {
  const { rows } = await b.admin(`select p.proname as f, p.prosecdef as definer, p.proconfig::text as cfg,
      has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth
    from pg_proc p where p.pronamespace = 'public'::regnamespace`);
  const abiertas = (rol) => rows.filter((r) => r[rol]).map((r) => r.f).sort();
  assert.deepEqual(abiertas("anon"), ["distancia_km", "gasolineras_cercanas", "opiniones_de", "valoracion_de"]);
  assert.deepEqual(abiertas("auth"), ["borrar_mi_cuenta", "consumo_real", "distancia_km", "endpoint_push_valido", "exportar_mis_datos",
    "gasolineras_cercanas", "opiniones_de", "registrar_push", "valoracion_de"]);
  for (const r of rows.filter((r) => r.definer)) assert.match(r.cfg || "", /search_path=/, r.f + " sin search_path fijo");
});

test("todas las tablas tienen RLS y anon no puede escribir en ninguna", async () => {
  const { rows } = await b.admin(`select c.relname as t, c.relrowsecurity as rls,
      has_table_privilege('anon', c.oid, 'insert') or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete') as escribe
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`);
  assert.ok(rows.length >= 21);
  for (const r of rows) { assert.ok(r.rls, r.t + " sin RLS"); assert.equal(r.escribe, false, r.t); }
});

test("las funciones del servidor rechazan a visitantes y usuarios", async () => {
  for (const [rol, uid] of [["anon", null], ["authenticated", ana]]) {
    for (const sql of ["select iniciar_importacion(now(), 1, 1, 1)", "select cargar_lote(gen_random_uuid(), 1, '[]')", "select publicar_importacion(gen_random_uuid())", "select descartar_importacion(gen_random_uuid())", "select * from alertas_a_notificar()", "select rearmar_alertas()",
      "select * from importaciones", "select * from importaciones_en_curso", "select * from importaciones_lotes", "select * from registro_opiniones"]) {
      await assert.rejects(b.como(rol, uid, sql), /permission denied/, `${rol}: ${sql}`);
    }
  }
  await b.servidor("select * from alertas_a_notificar()"); // el servidor sí puede
});

test("lo que se cree en el futuro nace cerrado", async () => {
  await b.admin("create function public.futura() returns int language sql security definer as 'select 1'");
  await b.admin("create table public.tabla_futura (x int)");
  await assert.rejects(b.anon("select futura()"), /permission denied/);
  await assert.rejects(b.user(ana, "select futura()"), /permission denied/);
  await assert.rejects(b.anon("select * from tabla_futura"), /permission denied/);
  await b.admin("drop function public.futura(); ".trim()); await b.admin("drop table public.tabla_futura");
});

test("un usuario no ve, modifica ni borra datos de otro", async () => {
  await b.user(ana, "insert into favoritos (gasolinera_id) values ('1')");
  await b.user(ana, "insert into vehiculos (marca, modelo, combustible_id, principal) values ('Seat', 'León', 'g95', true)");
  await b.user(ana, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.2)");
  await b.user(ana, "insert into repostajes (gasolinera_id, combustible_id, litros, precio_litro, importe_total) values ('1', 'g95', 40, 1.5, 60)");
  await b.user(ana, "select registrar_push('https://fcm.googleapis.com/fcm/send/ana', 'clave', 'auth')");
  await opinar(ana, 9);
  for (const t of ["favoritos", "vehiculos", "alertas", "repostajes", "suscripciones_push", "opiniones"]) {
    assert.equal((await b.user(ana, `select * from ${t}`)).rows.length, 1, "Ana ve lo suyo en " + t);
    assert.equal((await b.user(beto, `select * from ${t}`)).rows.length, 0, "Beto no ve " + t);
    assert.equal((await b.user(beto, `delete from ${t} returning 1`)).rows.length, 0, "Beto no borra " + t);
    await assert.rejects(b.anon(`select * from ${t}`), /permission denied/, "un visitante no lee " + t);
  }
  assert.equal((await b.user(beto, "select * from perfiles")).rows.length, 1);
  assert.equal((await b.user(beto, "select * from gasto_mensual")).rows.length, 0);
  assert.equal((await b.user(beto, `update perfiles set nombre = 'hack' where id = '${ana}' returning 1`)).rows.length, 0);
  assert.equal((await b.user(beto, "update vehiculos set marca = 'hack' returning 1")).rows.length, 0);
  assert.equal((await b.user(beto, "update alertas set precio_objetivo = 1 returning 1")).rows.length, 0);
  await assert.rejects(b.user(beto, `insert into favoritos (usuario_id, gasolinera_id) values ('${ana}', '2')`), /row-level security/);
  const veh = (await b.user(ana, "select id from vehiculos")).rows[0].id;
  await assert.rejects(b.user(beto, `insert into repostajes (vehiculo_id, combustible_id, litros, precio_litro, importe_total) values ('${veh}', 'g95', 10, 1.5, 15)`), /foreign key/);
});

test("nadie se hace premium ni cambia precios desde el navegador", async () => {
  await assert.rejects(b.user(ana, "update perfiles set tipo_cuenta = 'premium'"), /permission denied/);
  for (const sql of ["update precios_actuales set precio = 0.5", "delete from gasolineras", "insert into historial_precios (gasolinera_id, combustible_id, precio, fecha_actualizacion) values ('1','g95',1,now())", "update limites_plan set max_alertas = 999"]) {
    await assert.rejects(b.user(ana, sql), /permission denied/, sql);
    await assert.rejects(b.anon(sql), /permission denied/, sql);
  }
});

test("inyección SQL: los parámetros se tratan como datos", async () => {
  const malo = "1' or '1'='1'; drop table opiniones; --";
  assert.equal((await b.anon("select * from opiniones_de($1)", [malo])).rows.length, 0);
  assert.equal((await b.anon("select * from gasolineras_cercanas(40.4, -3.7, 10, $1)", [malo])).rows.length, 0);
  await assert.rejects(importar([...Array.from({ length: 12 }, (_, i) => estacion(i + 1)), estacion(malo, { g95: 1.5 }, { lat: 40.4 })]), /ESTACION_NO_VALIDA/);
  assert.ok((await cuenta("select count(*) from opiniones")) >= 1);
});

test("opiniones: límite diario que no se reinicia al borrar ni falseando la fecha", async () => {
  await assert.rejects(b.user(beto, "insert into opiniones (gasolinera_id, valoracion, comentario, creado_en) values ('1', 1, 'fecha inventada aquí', '2020-01-01')"), /permission denied/);
  await assert.rejects(b.user(beto, "insert into opiniones (gasolinera_id, valoracion, comentario, estado) values ('1', 1, 'estado inventado aquí', 'publicada')"), /permission denied/);
  for (let i = 1; i <= 5; i++) { await opinar(beto, i); await b.user(beto, "delete from opiniones"); }
  await assert.rejects(opinar(beto, 6), /DEMASIADAS_OPINIONES/);
});

test("opiniones: una por persona, sin enlaces y con nota válida", async () => {
  await opinar(carla, 1);
  await assert.rejects(opinar(carla, 1), /duplicate key/);
  await assert.rejects(opinar(carla, 2, "Mira esta oferta en https://spam.test"), /opiniones_sin_enlaces/);
  await assert.rejects(opinar(carla, 2, "corto"), /check constraint/);
  await assert.rejects(opinar(carla, 2, undefined, 9), /check constraint/);
});

test("opiniones: con 3 reportes se oculta y no se puede republicar borrándola", async () => {
  const [u1, u2, u3] = await Promise.all(["r1", "r2", "r3"].map((n) => b.usuario(n + "@prueba.test")));
  const id = (await opinar(dani, 7, "Opinión que será reportada")).rows[0].id;
  const reportar = (u) => b.user(u, "insert into reportes_opinion (opinion_id, motivo) values ($1, 'spam')", [id]);
  await assert.rejects(reportar(dani), /REPORTE_PROPIO/);
  await reportar(u1); await reportar(u2);
  await assert.rejects(reportar(u1), /duplicate key/);
  assert.equal((await b.anon("select * from opiniones_de('7')")).rows.length, 1);
  await reportar(u3);
  assert.equal((await b.anon("select * from opiniones_de('7')")).rows.length, 0);
  assert.equal((await b.user(dani, "delete from opiniones where id = $1 returning 1", [id])).rows.length, 0);
  await assert.rejects(opinar(dani, 7), /duplicate key/);
});

test("opiniones públicas: sin correo ni identificador del autor", async () => {
  const { fields } = await b.anon("select * from opiniones_de('1')");
  assert.deepEqual(fields.map((f) => f.name), ["id", "autor", "valoracion", "comentario", "creado_en", "es_mia"]);
});

test("límites de cuenta gratuita, también reactivando alertas", async () => {
  const u = await b.usuario("limites@prueba.test");
  const alerta = () => b.user(u, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.1)");
  for (let i = 0; i < 3; i++) await alerta();
  await assert.rejects(alerta(), /LIMITE_PLAN/);
  await b.user(u, "update alertas set estado = 'cumplida'");
  for (let i = 0; i < 3; i++) await alerta();
  await assert.rejects(b.user(u, "update alertas set estado = 'activa'"), /LIMITE_PLAN/);
  for (let i = 1; i <= 10; i++) await b.user(u, "insert into favoritos (gasolinera_id) values ($1)", [String(i)]);
  await assert.rejects(b.user(u, "insert into favoritos (gasolinera_id) values ('11')"), /LIMITE_PLAN/);
  const coche = () => b.user(u, "insert into vehiculos (marca, modelo, combustible_id) values ('Seat', 'Ibiza', 'g95')");
  await coche(); await coche(); await assert.rejects(coche(), /LIMITE_PLAN/);
  // varias filas en una sola petición tampoco se cuelan
  const v = await b.usuario("limites2@prueba.test");
  await assert.rejects(b.user(v, "insert into favoritos (gasolinera_id) select id from gasolineras"), /LIMITE_PLAN/);
  assert.equal((await b.user(v, "select * from favoritos")).rows.length, 0);
  await b.admin(`insert into repostajes (usuario_id, combustible_id, litros, precio_litro, importe_total) select '${v}', 'g95', 10, 1.5, 15 from generate_series(1, 5000)`);
  await assert.rejects(b.user(v, "insert into repostajes (combustible_id, litros, precio_litro, importe_total) values ('g95', 10, 1.5, 15)"), /LIMITE_REPOSTAJES/);
  // el premium caducado vuelve a los límites normales
  await b.admin(`update perfiles set tipo_cuenta = 'premium', premium_hasta = now() + interval '1 day' where id = '${u}'`); await coche();
  await b.admin(`update perfiles set premium_hasta = now() - interval '1 day' where id = '${u}'`); await assert.rejects(coche(), /LIMITE_PLAN/);
});

test("push: solo servicios de navegadores (SSRF) y traspaso con las claves", async () => {
  const reg = (u, e, k = "p", a = "a") => b.user(u, "select registrar_push($1, $2, $3)", [e, k, a]);
  for (const e of ["https://169.254.169.254/latest", "https://localhost/x", "https://fcm.googleapis.com.malo.test/x", "https://malo.test/fcm.googleapis.com/", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com@malo.test/"]) {
    await assert.rejects(reg(ana, e), /check constraint/, e);
  }
  await assert.rejects(b.user(ana, "insert into suscripciones_push (endpoint, p256dh, auth_clave) values ('https://fcm.googleapis.com/x', 'a', 'b')"), /permission denied/);
  const comun = "https://updates.push.services.mozilla.com/wpush/v2/tablet";
  await reg(ana, comun);
  await assert.rejects(reg(beto, comun, "otra", "clave"), /duplicate key/);          // sin las claves no se la queda
  await reg(beto, comun);                                                             // mismo navegador, otra persona
  assert.equal(await cuenta("select count(*) from suscripciones_push where endpoint = $1 and usuario_id = $2", [comun, beto]), 1);
  for (let i = 0; i < 12; i++) await reg(beto, "https://web.push.apple.com/" + i);
  assert.equal(await cuenta("select count(*) from suscripciones_push where usuario_id = $1", [beto]), 10);
});

test("consumo real con repostajes parciales y gasto mensual en hora española", async () => {
  const u = await b.usuario("consumo@prueba.test");
  const v = (await b.user(u, "insert into vehiculos (marca, modelo, combustible_id) values ('Seat', 'Ibiza', 'g95') returning id")).rows[0].id;
  for (const [f, k, l, lleno] of [["2026-01-31T23:30:00Z", 1000, 40, true], ["2026-02-10", 1300, 20, false], ["2026-02-20", 1500, 10, true]]) {
    await b.user(u, "insert into repostajes (vehiculo_id, combustible_id, fecha, litros, precio_litro, importe_total, kilometros, deposito_lleno, precio_medio_zona) values ($1, 'g95', $2, $3, 1.5, $4, $5, $6, 1.6)", [v, f, l, l * 1.5, k, lleno]);
  }
  assert.equal(Number((await b.user(u, "select consumo_real($1) as c", [v])).rows[0].c), 6);   // 30 L en 500 km
  assert.equal((await b.user(beto, "select consumo_real($1) as c", [v])).rows[0].c, null);        // de otro: nada
  const g = (await b.user(u, "select * from gasto_mensual")).rows;
  assert.equal(g.length, 1);                                                                       // el 31/01 a las 00:30 de Madrid ya es febrero
  assert.equal(Number(g[0].ahorro), 7);
});

test("importación: duplicados, precios que cambian, historial y datos antiguos", async () => {
  const x = await crearBase();
  const n = async (sql) => Number((await x.admin(sql)).rows[0].count);
  await x.importar([estacion(1), estacion(1), estacion(2)], "now() - interval '3 hours'");
  assert.equal(await n("select count(*) from gasolineras"), 2);
  assert.equal(await n("select count(*) from historial_precios"), 4);
  assert.equal((await x.importar([estacion(1), estacion(2)], "now() - interval '2 hours'")).cambios, 0);
  assert.equal(await n("select count(*) from historial_precios"), 4, "sin cambio de precio no crece el historial");
  const r = await x.importar([estacion(1, { g95: 1.45, diesel: 1.4, glp: 0.9 }), estacion(2, { diesel: 1.4 })], "now() - interval '1 hour'");
  assert.equal(r.cambios, 2);
  assert.equal(await n("select count(*) from historial_precios"), 6);
  assert.equal(await n("select count(*) from precios_actuales where gasolinera_id = '2'"), 1, "deja de vender gasolina");
  await assert.rejects(x.importar([estacion(1), estacion(2)], "now() - interval '20 hours'"), /DATOS_ANTIGUOS/);
  await assert.rejects(x.importar([estacion(1), estacion(2)], "null"), /FECHA_NO_VALIDA/);
  await assert.rejects(x.importar([estacion(1), estacion(2)], "now() + interval '1 hour'"), /FECHA_NO_VALIDA/);
});

const lista = (n, precio) => Array.from({ length: n }, (_, i) => estacion(i + 1, { g95: precio, diesel: precio }));
const foto = async (x) => (await x.admin("select combustible_id, precio::text, count(*)::int n, count(distinct fecha_ministerio)::int fechas from precios_actuales group by 1, 2 order by 1, 2")).rows;

test("así fallaba antes: con lotes sueltos, un corte deja precios mezclados", async () => {
  const x = await crearBase({ atomica: false });
  const imp = (l, f) => x.servidor(`select importar_precios($1, ${f})`, [JSON.stringify(l)]);
  await imp(lista(4, 1.5), "now() - interval '1 hour'");
  await imp(lista(4, 1.3).slice(0, 2), "now()");                       // llega el lote 1 y el 2 se pierde
  assert.deepEqual((await foto(x)).filter((f) => f.combustible_id === "g95").map((f) => [f.precio, f.n]), [["1.300", 2], ["1.500", 2]]);
});

test("importación de todo o nada: un fallo en cualquier punto deja intacta la anterior", async () => {
  const x = await crearBase(), sql = (q, p) => x.servidor(q, p);
  await x.importar(lista(6, 1.5), "now() - interval '1 hour'", 2);
  const antes = JSON.stringify(await foto(x)), hist = (await x.admin("select count(*)::int n from historial_precios")).rows[0].n;
  const igual = async (caso) => { assert.equal(JSON.stringify(await foto(x)), antes, caso); assert.equal((await x.admin("select count(*)::int n from historial_precios")).rows[0].n, hist, caso); };
  const abrir = async () => (await sql("select iniciar_importacion(now(), 3, 6, 12) id")).rows[0].id;
  const cargar = (id, k, l = lista(6, 1.3).slice((k - 1) * 2, k * 2)) => sql("select cargar_lote($1, $2, $3)", [id, k, JSON.stringify(l)]);
  const publicar = (id) => sql("select publicar_importacion($1)", [id]);
  for (const llegan of [[], [1], [1, 2], [1, 3], [2, 3]]) {
    const id = await abrir(); for (const k of llegan) await cargar(id, k);
    await igual("en espera no se ve nada: " + llegan); await assert.rejects(publicar(id), /IMPORTACION_INCOMPLETA/); await igual("lotes " + llegan);
  }
  let id = await abrir(); await cargar(id, 1); await cargar(id, 2); await cargar(id, 3, [estacion(5)]);
  await assert.rejects(publicar(id), /INCOHERENTE.*5 filas/); await igual("lote recortado");
  // el último lote trae una fila imposible: ya se habrían escrito las anteriores, y se deshace todo
  id = await abrir(); await cargar(id, 1); await cargar(id, 2); await cargar(id, 3, [estacion(5, { g95: 1.3, diesel: 1.3 }), estacion(6, { g95: 1.3, diesel: 1.3 }, { lat: 80 })]);
  await assert.rejects(publicar(id), /ESTACION_NO_VALIDA|PRECIO_NO_VALIDO/); await igual("fila imposible");
  // una importación nueva y correcta se publica entera, y una segunda vez ya no existe
  id = await abrir(); for (const k of [3, 1, 2]) await cargar(id, k); await publicar(id);
  assert.deepEqual((await foto(x)).map((f) => [f.combustible_id, f.precio, f.n, f.fechas]), [["diesel", "1.300", 6, 1], ["g95", "1.300", 6, 1]]);
  await assert.rejects(publicar(id), /IMPORTACION_DESCONOCIDA/);
  assert.equal((await x.admin("select count(*)::int n from importaciones_lotes where importacion_id = $1", [id])).rows[0].n, 0);
});

test("importación: una lista mucho más corta o sin precios se rechaza; a los dos días se acepta", async () => {
  const x = await crearBase(); await x.importar(lista(20, 1.5), "now() - interval '1 hour'");
  const antes = JSON.stringify(await foto(x));
  await assert.rejects(x.importar(lista(17, 1.3)), /LISTA_CORTA/);
  await assert.rejects(x.importar(lista(20, 1.3).map((e) => ({ ...e, precios: { g95: 1.3 } }))), /LISTA_CORTA/, "se ha quedado sin diésel");
  assert.equal(JSON.stringify(await foto(x)), antes);
  await x.admin("update importaciones set creado_en = now() - interval '3 days'"); await x.importar(lista(17, 1.3));
});

test("gasolinera que desaparece: su precio se quita al momento, la ficha al día siguiente, y el historial queda", async () => {
  const x = await crearBase(), n = async (q) => Number((await x.admin(q)).rows[0].count);
  await x.importar(lista(20, 1.5), "now() - interval '2 hours'"); await x.importar(lista(19, 1.5), "now() - interval '1 hour'");
  assert.equal(await n("select count(*) from precios_actuales where gasolinera_id = '20'"), 0);
  assert.equal(await n("select count(*) from gasolineras where activa"), 20);
  await x.importar(lista(20, 1.5), "now() - interval '30 minutes'");
  assert.equal(await n("select count(*) from historial_precios where gasolinera_id = '20'"), 2, "vuelve con el mismo precio: no es un cambio");
  await x.importar(lista(19, 1.5)); await x.admin("update gasolineras set actualizado_en = now() - interval '2 days' where id = '20'"); assert.equal((await x.importar(lista(19, 1.5))).retiradas, 1);
  assert.equal(await n("select count(*) from historial_precios where gasolinera_id = '20'"), 2);
});

test("importación del tamaño real: 11.500 gasolineras en 6 lotes", async () => {
  const x = await crearBase(), t = Date.now();
  const l = (p) => Array.from({ length: 11500 }, (_, i) => estacion(i + 1, { g95: p, diesel: p, diesel_premium: p, glp: 0.9 }, { lat: 36 + (i % 700) / 100 }));
  await x.importar(l(1.5), "now() - interval '1 hour'"); const r = await x.importar(l(1.49));
  assert.equal(r.estaciones, 11500); assert.equal(r.cambios, 34500); assert.equal((await foto(x)).every((f) => f.fechas === 1), true);
  console.log(`   dos importaciones completas en ${Date.now() - t} ms (${REAL ? "PostgreSQL real" : "PostgreSQL en WebAssembly"})`);
});

test("alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube", async () => {
  const x = await crearBase(); const u = await x.usuario("alerta@prueba.test");
  let horas = 9;
  const imp = (p) => x.importar([estacion(1, { g95: p })], `now() - interval '${horas--} hours'`);
  const avisos = async () => (await x.servidor("select * from alertas_a_notificar()")).rows;
  const avisar = (p) => x.servidor("update alertas set ultimo_aviso_en = now() - interval '4 hours', ultimo_precio = $1", [p]);
  await imp(1.5);
  await x.user(u, "insert into alertas (tipo, lat, lon, radio_km, combustible_id, precio_objetivo) values ('zona', 40.4, -3.7, 10, 'g95', 1.45)");
  assert.equal((await avisos()).length, 0);
  await imp(1.44); assert.equal((await avisos()).length, 0, "sin ningún dispositivo con avisos no ocupa sitio");
  await x.user(u, "select registrar_push('https://fcm.googleapis.com/fcm/send/x', 'p', 'a')"); assert.equal((await avisos()).length, 1);
  await avisar(1.44); assert.equal((await avisos()).length, 0, "mismo precio: no se repite");
  await imp(1.42); assert.equal((await avisos()).length, 1, "baja más");
  await avisar(1.42); await imp(1.6); await x.servidor("select rearmar_alertas()");
  await imp(1.43); assert.equal((await avisos()).length, 1, "subió y vuelve a bajar");
  await x.admin("update precios_actuales set fecha_ministerio = now() - interval '2 days'");
  assert.equal((await avisos()).length, 0, "con precios viejos no se avisa");
});

test("una gasolinera solo para socios no impide que la alerta de una zona se rearme", async () => {
  const x = await crearBase(), u = await x.usuario("zona@prueba.test"), avisos = async () => (await x.servidor("select * from alertas_a_notificar()")).rows.length; let horas = 9;
  const imp = (p) => x.importar([estacion(1, { g95: p }), estacion(2, { g95: 1.3 }, { tipo_venta: "R" })], `now() - interval '${horas--} hours'`);   // la de socios, siempre por debajo del objetivo
  await imp(1.5); await x.user(u, "insert into alertas (tipo, lat, lon, radio_km, combustible_id, precio_objetivo) values ('zona', 40.4, -3.7, 10, 'g95', 1.45)"); await x.user(u, "select registrar_push('https://fcm.googleapis.com/fcm/send/z', 'p', 'a')");
  assert.equal(await avisos(), 0, "la de socios no avisa"); await imp(1.42); assert.equal(await avisos(), 1);
  await x.servidor("update alertas set ultimo_aviso_en = now(), ultimo_precio = 1.42"); await x.servidor("select rearmar_alertas()"); assert.equal(await avisos(), 0, "sigue barata: no se repite");
  await imp(1.6); await x.servidor("select rearmar_alertas()"); await imp(1.43); assert.equal(await avisos(), 1, "subió y ha vuelto a bajar");
});
test("RGPD: exportar solo lo propio y borrar la cuenta sin dejar rastro", async () => {
  const d = (await b.user(ana, "select exportar_mis_datos() as d")).rows[0].d;
  assert.equal(d.perfil.id, ana); assert.equal(d.favoritos.length, 1);
  assert.ok(!JSON.stringify(d).includes(beto));
  await assert.rejects(b.anon("select borrar_mi_cuenta()"), /permission denied/);
  await assert.rejects(b.user(null, "select borrar_mi_cuenta()"), /NO_AUTENTICADO/);
  await b.user(ana, "select borrar_mi_cuenta()");
  for (const t of ["favoritos", "vehiculos", "alertas", "repostajes", "opiniones", "suscripciones_push", "registro_opiniones"]) {
    assert.equal(await cuenta(`select count(*) from ${t} where usuario_id = $1`, [ana]), 0, t);
  }
  assert.equal(await cuenta("select count(*) from auth.users where id = $1", [beto]), 1);
});

test("la migración de refuerzo se puede repetir y el reinicio deja todo limpio", async () => {
  const sql = (r) => readFileSync(new URL("../supabase/" + r, import.meta.url), "utf8");
  const x = await crearBase();
  await x.pg.exec(sql(MIGRACIONES.refuerzo)); await x.pg.exec(sql(MIGRACIONES.atomica)); await x.pg.exec(sql(MIGRACIONES.atomica));
  await x.pg.exec(sql(MIGRACIONES.revision)); await x.pg.exec(sql(MIGRACIONES.revision)); await x.importar([estacion(1)]);
  assert.equal(Number((await x.admin("select count(*) from pg_proc where proname in ('iniciar_importacion', 'cargar_lote', 'publicar_importacion')")).rows[0].count), 3, "no queda ninguna versión antigua");
  assert.equal(Number((await x.admin("select count(*) from pg_proc where proname in ('importar_precios', 'cerrar_importacion')")).rows[0].count), 0);
  await x.pg.exec(sql("reiniciar_esquema.sql"));
  const { rows } = await x.admin("select (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v')) + (select count(*) from pg_proc where pronamespace = 'public'::regnamespace) as n");
  assert.equal(Number(rows[0].n), 0);
  await x.pg.exec(sql(MIGRACIONES.inicial)); await x.pg.exec(sql("semillas.sql")); await x.pg.exec(sql(MIGRACIONES.refuerzo)); await x.pg.exec(sql(MIGRACIONES.atomica)); await x.pg.exec(sql(MIGRACIONES.revision));
});

test("quitar un vehículo conserva sus repostajes; borrar la cuenta sigue borrándolo todo", async () => {
  for (const revision of [false, true]) {
    const x = await crearBase({ revision }), u = await x.usuario("coche@prueba.test");
    const v = (await x.user(u, "insert into vehiculos (marca, modelo, combustible_id) values ('Seat', 'Ibiza', 'g95') returning id")).rows[0].id;
    await x.user(u, "insert into repostajes (vehiculo_id, combustible_id, litros, precio_litro, importe_total) values ($1, 'g95', 10, 1.5, 15)", [v]);
    await x.user(u, "delete from vehiculos where id = $1", [v]);
    const r = (await x.user(u, "select vehiculo_id, usuario_id from repostajes")).rows;
    if (!revision) { assert.equal(r.length, 0, "así fallaba antes"); continue; }
    assert.deepEqual(r, [{ vehiculo_id: null, usuario_id: u }]);
    await x.user(u, "select borrar_mi_cuenta()"); assert.equal(Number((await x.admin("select count(*) from repostajes")).rows[0].count), 0);
  }
});

test("la función del servidor funciona aunque el proyecto no abra nada a service_role por defecto", async () => {
  const x = await crearBase(), u = await x.usuario("servidor@prueba.test");
  await x.admin("revoke all on all tables in schema public from service_role");
  await x.pg.exec(readFileSync(new URL("../supabase/" + MIGRACIONES.revision, import.meta.url), "utf8"));
  await x.importar([estacion(1)]);
  await x.user(u, "select registrar_push('https://fcm.googleapis.com/fcm/send/x', 'p', 'a')");
  await x.user(u, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.6)");
  const [a] = (await x.servidor("select * from alertas_a_notificar()")).rows; await x.servidor("select rearmar_alertas()");
  await x.servidor("select endpoint, p256dh, auth_clave from suscripciones_push where usuario_id = $1", [u]);
  await x.servidor("update alertas set ultimo_aviso_en = now(), ultimo_precio = 1.5 where id = $1", [a.alerta_id]);
  await x.servidor("delete from suscripciones_push where endpoint = 'https://fcm.googleapis.com/fcm/send/x'");
  await x.servidor("insert into importaciones (error) values ('prueba')");
  await assert.rejects(x.servidor("select * from repostajes"), /permission denied/, "y no lee lo que no necesita");
});
