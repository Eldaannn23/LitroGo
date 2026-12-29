// Avisos sin duplicados: el código de verdad de la función (enviarAvisos) y las funciones de verdad de la base, con el RELOJ
// CONTROLADO. Nadie espera: el tiempo solo pasa cuando la prueba lo dice, y la base se entera porque se le atrasan sus fechas.
// Con PG_PRUEBAS se ejecuta además contra un PostgreSQL de verdad.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import http from "node:http";
import https from "node:https";
import { stripTypeScriptTypes } from "node:module";
import { crearBase, estacion } from "./ayuda/base.mjs";

const ts = readFileSync(new URL("../supabase/functions/importar-precios/index.ts", import.meta.url), "utf8");
const codigo = stripTypeScriptTypes(ts.slice(ts.indexOf("type Alerta ="), ts.indexOf("const json = (cuerpo")));
const { enviarAvisos, mandarPush, TURNO_S } = new Function("webpush", "http", "https", "console", codigo + "; return { enviarAvisos, mandarPush, TURNO_S };")(
  { generateRequestDetails: (s, texto) => ({ endpoint: s.endpoint, method: "POST", headers: {}, body: texto }) }, http, https, { error() {} });

const MIN = 60000;
/** Una base con n alertas cumplidas de n personas, cada una con su dispositivo, y un reloj que se mueve a mano. */
async function mundo(n, mas = {}) {
  const x = await crearBase(mas), m = { x, t: Date.now(), enviados: [], dormidos: [], anotado: [], reservados: 0 };
  await x.importar([estacion(1, { g95: 1.4 })]);
  await x.admin("insert into auth.users (email) select 'u' || i || '@prueba.test' from generate_series(1, $1::int) i", [n]);
  await x.admin("insert into alertas (usuario_id, tipo, gasolinera_id, combustible_id, precio_objetivo) select id, 'gasolinera', '1', 'g95', 1.5 from auth.users");
  await x.admin("insert into suscripciones_push (usuario_id, endpoint, p256dh, auth_clave, creado_en) select id, 'https://fcm.googleapis.com/fcm/send/' || email, 'p', 'a', now() - interval '1 day' from auth.users");
  /** Pasan "ms": para la base, todo lo apuntado ocurrió ese tiempo antes. Después despierta a quien tocaba. */
  m.pasar = async (ms) => {
    m.t += ms;
    const h = `make_interval(secs => ${ms / 1000})`;
    await x.admin(`update turnos set hasta = hasta - ${h}`);
    await x.admin(`update alertas set ultimo_aviso_en = ultimo_aviso_en - ${h}`);
    if (mas.final !== false) await x.admin(`update avisos_en_curso set reservado_en = reservado_en - ${h}, previo_en = previo_en - ${h}`);
    const ya = m.dormidos.filter((d) => d.hasta <= m.t); m.dormidos = m.dormidos.filter((d) => d.hasta > m.t); for (const d of ya) d.seguir(); await respirar();
  };
  m.dormir = (ms) => new Promise((seguir) => m.dormidos.push({ hasta: m.t + ms, seguir }));
  /** Una ejecución de la función. "enviar" decide qué pasa con cada aviso. */
  m.ejecutar = (quien, enviar, op = {}) => enviarAvisos({
    rpc: async (f, a = {}) => { const roto = m.romper?.(f); if (roto) return roto; const k = Object.keys(a); try { const r = await x.servidor(`select * from public.${f}(${k.map((c, i) => `${c} => $${i + 1}`).join(", ")})`, k.map((c) => (typeof a[c] === "object" && a[c] ? JSON.stringify(a[c]) : a[c]))); const fila = r.rows[0]; return { data: f === "alertas_a_notificar" ? r.rows : fila ? fila[f] : null, error: null }; } catch (error) { return { data: null, error }; } },
    suscripciones: async (u) => ({ data: (await x.servidor("select id, endpoint, p256dh, auth_clave, creado_en from suscripciones_push where usuario_id = $1", [u])).rows, error: null }),
    borrar: (id) => x.servidor("delete from suscripciones_push where id = $1", [id]),
    enviar: async (s, a) => { m.reservados++; const r = await enviar(s, a); m.reservados--; if (r === "enviado" || r === "incierto-enviado") m.enviados.push({ quien, a: s.endpoint.split("/").pop(), t: m.t }); return r === "incierto-enviado" ? "incierto" : r; },
    ahora: () => m.t, limite: Infinity, anotar: (...t) => m.anotado.push(quien + ": " + t.join(" ")), ...op,
  });
  m.repetidos = () => { const c = {}; for (const e of m.enviados) c[e.a] = (c[e.a] || 0) + 1; return Object.entries(c).filter(([, k]) => k > 1); };
  m.pendientes = async () => (await x.servidor("select * from alertas_a_notificar()")).rows.length;
  return m;
}
const tic = () => new Promise((r) => setImmediate(r));
const respirar = async () => { for (let i = 0; i < 5; i++) await tic(); }; // cede el paso a las consultas; no es una espera
const hasta = async (cond, que) => { for (const t0 = Date.now(); Date.now() - t0 < 20000;) { if (await cond()) return; await tic(); } assert.fail("no ha llegado a pasar: " + que); };
/** Mueve el reloj a pasos hasta que terminen todas. Devuelve los minutos simulados. */
async function avanzar(m, promesas, paso, cada) {
  let fin = false; const todas = Promise.allSettled(promesas).then((r) => { fin = true; return r; }), t0 = m.t;
  for (let i = 0; !fin && i < 1000; i++) { await hasta(() => fin || (m.dormidos.length && m.dormidos.length === m.reservados), "todos los del lote esperan"); if (fin) break; await m.pasar(paso); if (cada) await cada(); }
  return { r: await todas, min: (m.t - t0) / MIN };
}

test("una ejecución de más de diez minutos conserva el turno porque lo renueva; las demás, cada minuto, no pueden entrar", async () => {
  const m = await mundo(800), otras = []; // 80 lotes de 9 s: 12 minutos
  const a = m.ejecutar("A", async () => { await m.dormir(9000); return "enviado"; });
  const { r: [ra], min } = await avanzar(m, [a], 9000, async () => { if (m.enviados.length % 70 === 0) otras.push(await m.ejecutar("B", async () => "enviado")); });
  assert.ok(min > 10, `han pasado ${min} minutos`); assert.equal(ra.value.avisadas, 800); assert.equal(m.enviados.length, 800); assert.deepEqual(m.repetidos(), []);
  assert.ok(otras.length >= 10, "B lo ha intentado " + otras.length); assert.ok(otras.slice(0, -1).every((o) => /otra ejecución/.test(o.avisos))); assert.ok(m.enviados.every((e) => e.quien === "A"));
  assert.equal(await m.pendientes(), 0); assert.deepEqual((await m.x.admin("select * from turnos")).rows, []);
});
test("dos ejecuciones durante más de diez minutos: la primera se queda congelada, pierde el turno y al despertar se para", async () => {
  const m = await mundo(600); let congelada = null, n = 0;
  // A envía dos lotes con normalidad y en el tercero se congela 11 minutos (el servicio de avisos no contesta y el proceso está parado)
  const a = m.ejecutar("A", async () => { if (++n <= 20) { await m.dormir(5000); return "enviado"; } congelada ??= m.t; await m.dormir(11 * MIN); return "enviado"; });
  await hasta(() => m.dormidos.length === 10, "A trabaja"); while (!congelada) await m.pasar(5000); await hasta(() => m.dormidos.length === 10, "A congelada");
  assert.match((await m.ejecutar("B", async () => "enviado")).avisos, /otra ejecución/, "el turno de A sigue en vigor");
  await m.pasar(TURNO_S * 1000 + 1000);
  const b = m.ejecutar("B", async () => { await m.dormir(9500); return "enviado"; }), { r, min } = await avanzar(m, [a, b], 9500);
  assert.ok(min > 9 && m.t - congelada > 10 * MIN, "las dos han coincidido más de diez minutos"); const [ra, rb] = r.map((y) => y.value);
  assert.match(ra.avisos, /turno perdido/); assert.ok(m.anotado.some((l) => /^A: .*TURNO_PERDIDO/.test(l)));
  const deA = m.enviados.filter((e) => e.quien === "A"); assert.equal(deA.length, 30, "A solo termina el lote que ya tenía reservado; ni uno más");
  assert.equal(rb.avisadas, 570); assert.equal(m.enviados.length, 600, "nadie se queda sin aviso"); assert.deepEqual(m.repetidos(), []);
});
test("así fallaba antes: el turno de diez minutos se acababa y las dos mandaban los mismos", async () => {
  const x = await crearBase({ final: false }); // las funciones de la fase 4 y su manera de usarlas: leer la lista una vez y enviarla entera
  await x.importar([estacion(1, { g95: 1.4 })]); const u = await x.usuario("a@prueba.test"); await x.admin("insert into alertas (usuario_id, tipo, gasolinera_id, combustible_id, precio_objetivo) values ($1, 'gasolinera', '1', 'g95', 1.5)", [u]); await x.admin("insert into suscripciones_push (usuario_id, endpoint, p256dh, auth_clave) values ($1, 'https://fcm.googleapis.com/fcm/send/a', 'p', 'a')", [u]);
  const tomar = async () => (await x.servidor("select tomar_turno('avisos', 600) t")).rows[0].t, leer = async () => (await x.servidor("select * from alertas_a_notificar()")).rows.length;
  assert.ok(await tomar()); assert.equal(await leer(), 1); await x.admin("update turnos set hasta = hasta - interval '601 seconds'"); assert.ok(await tomar(), "B entra"); assert.equal(await leer(), 1, "y lee la misma alerta que A todavía va a enviar");
});
test("si el proceso se detiene con el turno casi acabado, no empieza envíos nuevos y lo no enviado queda pendiente", async () => {
  const m = await mundo(10); let lento = true;
  const r = await m.ejecutar("A", async () => "enviado", { suscripciones: async (u) => { if (lento) { lento = false; await m.pasar((TURNO_S - 9) * 1000); } return { data: (await m.x.servidor("select * from suscripciones_push where usuario_id = $1", [u])).rows, error: null }; } });
  assert.deepEqual([r.push, m.enviados.length], [0, 0]); assert.equal(await m.pendientes(), 10); assert.equal((await m.ejecutar("B", async () => "enviado")).push, 10);
});
test("interrumpida a mitad del envío: no se repite lo que pudo salir y la siguiente manda el resto", async () => {
  const m = await mundo(25); let n = 0;
  m.ejecutar("A", () => (++n <= 10 ? "enviado" : new Promise(() => {}))).catch(() => {}); // del segundo lote no vuelve nunca: proceso muerto
  await hasta(() => n === 20, "segundo lote en marcha"); assert.match((await m.ejecutar("B", async () => "enviado")).avisos, /otra ejecución/);
  await m.pasar((TURNO_S + 1) * 1000); const r = await m.ejecutar("B", async () => "enviado"); assert.equal(r.push, 5, "solo los que A no llegó a reservar"); assert.deepEqual(m.repetidos(), []);
  assert.equal((await m.x.admin("select count(*)::int n from avisos_en_curso")).rows[0].n, 10, "los diez dudosos quedan apuntados");
  await m.pasar(23 * 60 * MIN); await m.x.admin("update precios_actuales set fecha_ministerio = now()"); assert.equal(await m.pendientes(), 0, "a las 23 horas, todavía no");
  await m.pasar(61 * MIN); assert.equal((await m.ejecutar("C", async () => "enviado")).push, 10, "a las 24, sí: el primero ya no puede llegar"); assert.equal((await m.x.admin("select count(*)::int n from avisos_en_curso")).rows[0].n, 0);
});
test("Google no contesta a tiempo: no se repite; un rechazo seguro deja la alerta como estaba y se reintenta", async () => {
  const m = await mundo(3), que = { "u1@prueba.test": "incierto-enviado", "u2@prueba.test": "rechazado", "u3@prueba.test": "enviado" }, f = (s) => que[s.endpoint.split("/").pop()];
  await m.x.admin("update alertas set ultimo_aviso_en = now() - interval '8 days', ultimo_precio = 1.45"); const antes = (await m.x.admin("select a.id, ultimo_aviso_en::text f, ultimo_precio::text p from alertas a join auth.users u on u.id = usuario_id where email = 'u2@prueba.test'")).rows[0];
  const r = await m.ejecutar("A", f); assert.deepEqual([r.push, r.inciertas, r.fallidas, r.avisadas], [1, 1, 1, 1]);
  assert.deepEqual((await m.x.admin("select id, ultimo_aviso_en::text f, ultimo_precio::text p from alertas where id = $1", [antes.id])).rows[0], antes, "restaurada al microsegundo");
  que["u2@prueba.test"] = "enviado"; const s = await m.ejecutar("B", f); assert.equal(s.push, 1); assert.deepEqual(m.repetidos(), []);
});
test("se cambia, pausa o borra la alerta mientras espera su turno: ya no sale", async () => {
  const m = await mundo(14); let hecho = false;
  const r = await m.ejecutar("A", async () => { if (!hecho) { hecho = true; const l = (await m.x.admin("select id from alertas where ultimo_aviso_en is null order by id")).rows.map((y) => y.id); assert.equal(l.length, 4); await m.x.admin("update alertas set estado = 'pausada' where id = $1", [l[0]]); await m.x.admin("update alertas set precio_objetivo = 1.3 where id = $1", [l[1]]); await m.x.admin("delete from alertas where id = $1", [l[2]]); } return "enviado"; });
  assert.equal(r.push, 11);
});
test("un error o una excepción en cualquier paso suelta el turno", async () => {
  const m = await mundo(2), turnos = async () => (await m.x.admin("select * from turnos")).rows;
  for (const f of ["rearmar_alertas", "alertas_a_notificar", "reservar_avisos", "cerrar_aviso"]) for (const modo of ["error", "excepción"]) {
    m.romper = (g) => { if (g !== f) return null; if (modo === "excepción") throw new Error("roto"); return { data: null, error: { message: "roto" } }; };
    await m.ejecutar("A", async () => "rechazado").catch((e) => assert.match(e.message, /roto/)); m.romper = null; assert.deepEqual(await turnos(), [], `${f} (${modo})`);
  }
  assert.equal(await m.pendientes(), 0, "si no se ha podido apuntar el resultado, no se arriesga a repetir"); await m.x.admin("update alertas set ultimo_aviso_en = null");
  await assert.rejects(m.ejecutar("A", async () => "enviado", { suscripciones: async () => { throw new Error("sin red"); } }), /sin red/); assert.deepEqual(await turnos(), []);
});
test("solo el dueño renueva, reserva, cierra o suelta; un turno caducado está perdido aunque nadie lo haya cogido", async () => {
  const m = await mundo(1), s = async (q, p) => (await m.x.servidor("select " + q + " r", p)).rows[0].r, otro = "00000000-0000-4000-8000-000000000000", id = (await m.x.admin("select id from alertas")).rows[0].id, pedir = JSON.stringify([{ alerta_id: id, precio: 1.4 }]);
  const t = await s("tomar_turno('avisos', 60)"); assert.equal(await s("renovar_turno('avisos', $1, 60)", [otro]), false); assert.equal(await s("renovar_turno('avisos', $1, 60)", [t]), true);
  await assert.rejects(s("reservar_avisos($1, $2, 60)", [otro, pedir]), /TURNO_PERDIDO/); assert.deepEqual(await s("reservar_avisos($1, $2, 60)", [t, pedir]), [id]); assert.deepEqual(await s("reservar_avisos($1, $2, 60)", [t, pedir]), [id], "repetida (respuesta perdida)");
  await s("cerrar_aviso($1, $2, false)", [otro, id]); assert.equal((await m.x.admin("select count(*)::int n from avisos_en_curso")).rows[0].n, 1, "no era suya"); await s("cerrar_aviso($1, $2, false)", [t, id]); assert.equal(await m.pendientes(), 1, "vuelve a como estaba al principio, no a la reserva repetida");
  await s("soltar_turno('avisos', $1)", [otro]); assert.equal(await s("tomar_turno('avisos', 60)"), null); await m.pasar(61000);
  assert.equal(await s("renovar_turno('avisos', $1, 60)", [t]), false); await assert.rejects(s("reservar_avisos($1, $2, 60)", [t, pedir]), /TURNO_PERDIDO/); assert.ok(await s("tomar_turno('avisos', 60)"));
  const u = await m.x.usuario("z@prueba.test"); for (const q of ["select renovar_turno('avisos', gen_random_uuid(), 60)", "select reservar_avisos(gen_random_uuid(), '[]', 60)", "select cerrar_aviso(gen_random_uuid(), gen_random_uuid(), false)", "select * from avisos_en_curso"]) { await assert.rejects(m.x.anon(q), /permission denied/); await assert.rejects(m.x.user(u, q), /permission denied/); }
});
test("se acaba el tiempo de la función: para entre lotes y deja el resto para la próxima", async () => {
  const m = await mundo(35), r = await m.ejecutar("A", async () => { m.t += 100; return "enviado"; }, { limite: m.t + 1500 }); assert.deepEqual([r.push, r.pendientes], [20, 15]); assert.match(r.avisos, /tiempo/); assert.equal((await m.ejecutar("B", async () => "enviado")).push, 15); assert.deepEqual(m.repetidos(), []);
});
test("el envío de verdad: contesta, rechaza, caduca, se cuelga, gotea, corta y no hay nadie", async () => {
  let n = 0; const s = createServer((q, r) => { n++; const c = q.url.slice(1); if (/^\d+$/.test(c)) { r.writeHead(+c, +c === 302 ? { Location: "/201" } : {}); return r.end(); } if (c === "corta") return q.socket.destroy(); if (c === "gotea") { q.socket.write("HTTP/1.1 201 Cre"); const i = setInterval(() => q.socket.write("a"), 40); q.socket.on("close", () => clearInterval(i)); } });
  s.on("clientError", () => {}); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); const b = `http://127.0.0.1:${s.address().port}/`, m = (r, url = b) => mandarPush({ endpoint: url + r }, { etiqueta: "alerta-1" }, 300);
  for (const [r, q] of [["201", "enviado"], ["200", "enviado"], ["302", "rechazado"], ["400", "rechazado"], ["404", "caducado"], ["410", "caducado"], ["429", "rechazado"], ["503", "rechazado"], ["corta", "incierto"], ["cuelga", "incierto"], ["gotea", "incierto"]]) { n = 0; const t = Date.now(); assert.equal(await m(r), q, r); assert.equal(n, 1, r + ": una sola petición, sin reintentos ni saltos"); assert.ok(Date.now() - t < 1500, r); }
  s.closeAllConnections(); await new Promise((ok) => s.close(ok)); assert.equal(await m("201", b), "rechazado", "no se llega a conectar: seguro que no ha salido");
});
test("el texto del aviso lleva la unidad del Ministerio: €/kg para gas natural e hidrógeno, €/L para lo demás", async () => {
  const textos = [], alertas = ["g95", "glp", "adblue", "gnc", "gnl", "hidrogeno"].map((c) => ({ alerta_id: c, usuario_id: "u", rotulo: c, combustible_id: c, precio: 1.2, precio_objetivo: 1.5 }));
  const rpc = async (f, a) => ({ data: { tomar_turno: "t", alertas_a_notificar: alertas, reservar_avisos: a?.p_avisos?.map((x) => x.alerta_id) }[f] ?? null, error: null });
  const r = await enviarAvisos({ rpc, suscripciones: async () => ({ data: [{ id: "1", creado_en: "2026-01-01" }], error: null }), borrar: async () => {}, enviar: async (_, a) => { textos.push(a.texto); return "enviado"; }, ahora: Date.now, limite: Infinity, anotar() {} });
  assert.equal(r.avisadas, 6); for (const t of textos) assert.match(t, /^(gnc|gnl|hidrogeno)/.test(t) ? /: 1,200 €\/kg \(tu objetivo: 1,500 €\/kg\)$/ : /: 1,200 €\/L \(tu objetivo: 1,500 €\/L\)$/);
});
