// Pruebas de base de datos y seguridad sobre un PostgreSQL real, con usuarios distintos.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crearBase, estacion, MIGRACIONES } from "./ayuda/base.mjs";

let b, ana, beto, carla, dani;
const cuenta = async (sql, p) => Number((await b.admin(sql, p)).rows[0].count);
const importar = (lista, fecha = "now()") => b.servidor(`select public.importar_precios($1, ${fecha}) as n`, [JSON.stringify(lista)]);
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
  assert.ok(rows.length >= 19);
  for (const r of rows) { assert.ok(r.rls, r.t + " sin RLS"); assert.equal(r.escribe, false, r.t); }
});

test("las funciones del servidor rechazan a visitantes y usuarios", async () => {
  for (const [rol, uid] of [["anon", null], ["authenticated", ana]]) {
    for (const sql of ["select importar_precios('[]', now())", "select * from alertas_a_notificar()", "select rearmar_alertas()",
      "select cerrar_importacion(now(), 1, 1)", "select * from importaciones", "select * from registro_opiniones"]) {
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
  await assert.rejects(importar([estacion(malo, { g95: 1.5 }, { lat: 40.4 })]), /check constraint/);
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
  const imp = (l, f) => x.servidor(`select importar_precios($1, ${f}) as n`, [JSON.stringify(l)]);
  const n = async (sql) => Number((await x.admin(sql)).rows[0].count);
  await imp([estacion(1), estacion(1), estacion(2)], "now() - interval '3 hours'");
  assert.equal(await n("select count(*) from gasolineras"), 2);
  assert.equal(await n("select count(*) from historial_precios"), 4);
  await imp([estacion(1), estacion(2)], "now() - interval '2 hours'");
  assert.equal(await n("select count(*) from historial_precios"), 4, "sin cambio de precio no crece el historial");
  await imp([estacion(1, { g95: 1.45 }), estacion(2)], "now() - interval '1 hour'");
  assert.equal(await n("select count(*) from historial_precios"), 5);
  assert.equal(await n("select count(*) from precios_actuales where gasolinera_id = '1'"), 1, "deja de vender diésel");
  await assert.rejects(imp([estacion(1, { g95: 1.1 })], "now() - interval '5 days'"), /DATOS_ANTIGUOS/);
  await assert.rejects(imp([estacion(1)], "null"), /FECHA_NO_VALIDA/);
  await assert.rejects(imp([estacion(1)], "now() + interval '2 days'"), /FECHA_NO_VALIDA/);
  // gasolinera desaparecida: no se retira con una lista corta; sí con una completa
  await x.admin("update gasolineras set actualizado_en = now() - interval '2 days' where id = '2'");
  assert.equal((await x.servidor("select cerrar_importacion(now(), 1, 0) as r")).rows[0].r, 0);
  assert.equal((await x.servidor("select cerrar_importacion(now(), 2, 0) as r")).rows[0].r, 1);
  assert.equal(await n("select count(*) from gasolineras where activa"), 1);
  assert.equal(await n("select count(*) from precios_actuales where gasolinera_id = '2'"), 0);
  assert.ok((await n("select count(*) from historial_precios where gasolinera_id = '2'")) > 0, "el historial se conserva");
});

test("alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube", async () => {
  const x = await crearBase(); const u = await x.usuario("alerta@prueba.test");
  let horas = 9;
  const imp = (p) => x.servidor(`select importar_precios($1, now() - interval '${horas--} hours')`, [JSON.stringify([estacion(1, { g95: p })])]);
  const avisos = async () => (await x.servidor("select * from alertas_a_notificar()")).rows;
  const avisar = (p) => x.servidor("update alertas set ultimo_aviso_en = now() - interval '4 hours', ultimo_precio = $1", [p]);
  await imp(1.5);
  await x.user(u, "insert into alertas (tipo, lat, lon, radio_km, combustible_id, precio_objetivo) values ('zona', 40.4, -3.7, 10, 'g95', 1.45)");
  assert.equal((await avisos()).length, 0);
  await imp(1.44); assert.equal((await avisos()).length, 1);
  await avisar(1.44); assert.equal((await avisos()).length, 0, "mismo precio: no se repite");
  await imp(1.42); assert.equal((await avisos()).length, 1, "baja más");
  await avisar(1.42); await imp(1.6); await x.servidor("select rearmar_alertas()");
  await imp(1.43); assert.equal((await avisos()).length, 1, "subió y vuelve a bajar");
  await x.admin("update precios_actuales set fecha_ministerio = now() - interval '2 days'");
  assert.equal((await avisos()).length, 0, "con precios viejos no se avisa");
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
  await x.pg.exec(sql(MIGRACIONES.refuerzo));
  await x.pg.exec(sql("reiniciar_esquema.sql"));
  const { rows } = await x.admin("select (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v')) + (select count(*) from pg_proc where pronamespace = 'public'::regnamespace) as n");
  assert.equal(Number(rows[0].n), 0);
  await x.pg.exec(sql(MIGRACIONES.inicial)); await x.pg.exec(sql("semillas.sql")); await x.pg.exec(sql(MIGRACIONES.refuerzo));
});
