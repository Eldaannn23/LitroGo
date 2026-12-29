// Avisos push desde la Edge Function real, con el servicio de avisos SIMULADO (el real se prueba en con-internet/push.test.mjs).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crearBase } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";
import { arrancarFuncion, cruda, lista } from "./ayuda/funcion.mjs";

let base, sb, fn, falso, carpeta, enviados = [], codigos = {}, demora = 0;
before(async () => {
  falso = createServer(async (q, r) => { let t = ""; for await (const x of q) t += x; const e = JSON.parse(t); enviados.push(e); if (demora) await new Promise((ok) => setTimeout(ok, demora)); r.writeHead(codigos[e.endpoint] || 201); r.end(); });
  await new Promise((ok) => falso.listen(0, "127.0.0.1", ok));
  carpeta = mkdtempSync(join(tmpdir(), "litrogo-")); const mapa = join(carpeta, "mapa.json");
  writeFileSync(mapa, JSON.stringify({ imports: { "npm:web-push@3.6.7": new URL("./ayuda/push-falso.mjs", import.meta.url).href } }));
  base = await crearBase(); sb = await crearServidor(base);
  fn = await arrancarFuncion(sb, { puerto: 8792, opciones: ["--import-map=" + mapa], env: { PUSH_FALSO: `http://127.0.0.1:${falso.address().port}/`, VAPID_PUBLIC_KEY: "p", VAPID_PRIVATE_KEY: "k", VAPID_CONTACTO: "mailto:prueba@ejemplo.test" } });
}, { timeout: 60000 });
after(() => { fn?.cerrar(); sb?.cerrar(); falso?.close(); rmSync(carpeta, { recursive: true, force: true }); });

const FCM = "https://fcm.googleapis.com/fcm/send/";
let hace = 50; // minutos: cada importación es algo más nueva que la anterior
const importar = async (precio) => { enviados = []; fn.respuesta = lista([1, 2, 3].map((i) => cruda(i, i === 1 ? precio : "1,900")), new Date(Date.now() - hace-- * 60000).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(",", "")); const r = await fn.llamar(); assert.equal(r.st, 200, JSON.stringify(r.j)); return r.j; };
const subs = async () => (await base.admin("select endpoint from suscripciones_push order by 1")).rows.map((r) => r.endpoint.replace(FCM, ""));

test("avisa a quien toca, retira suscripciones caducadas y no da por avisado a quien no lo recibió", async () => {
  await importar("1,600");
  const [ana, beto, caro, sin] = await Promise.all(["ana", "beto", "caro", "sin"].map((n) => base.usuario(n + "@prueba.test")));
  for (const u of [ana, beto, caro, sin]) await base.user(u, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.5)");
  for (const [u, e] of [[ana, "movil"], [ana, "viejo"], [beto, "caducado"], [caro, "averiado"]]) await base.user(u, "select registrar_push($1, 'p', 'a')", [FCM + e]);
  await base.admin("update suscripciones_push set creado_en = now() - interval '1 day'"); // las recién hechas se tratan aparte
  assert.equal((await importar("1,550")).push, 0, "por encima del objetivo no avisa");
  codigos = { [FCM + "viejo"]: 410, [FCM + "caducado"]: 404, [FCM + "averiado"]: 500 };
  let r = await importar("1,450");
  assert.deepEqual([r.avisadas, r.push, r.caducadas, r.fallidas], [1, 1, 2, 1]);
  assert.deepEqual(await subs(), ["averiado", "movil"], "las caducadas se borran; un fallo pasajero, no");
  const bien = enviados.find((e) => e.endpoint.endsWith("movil")).texto; assert.match(bien.texto, /REPSOL: 1,450 .*objetivo: 1,500/); assert.equal(bien.url, "alertas.html");
  codigos = {}; r = await importar("1,450");
  assert.deepEqual([r.avisadas, enviados.length], [1, 1], "a Ana no se le repite; a Caro, que no lo recibió, sí le llega ahora"); assert.ok(enviados[0].endpoint.endsWith("averiado"));
  await base.user(beto, "select registrar_push($1, 'p', 'a')", [FCM + "nuevo"]); r = await importar("1,450"); assert.equal(enviados[0].endpoint, FCM + "nuevo", "Beto vuelve a registrarse y recibe su aviso");
});
test("un dispositivo recién registrado no se borra porque el servicio de avisos aún no lo conozca", async () => {
  const u = await base.usuario("reciente@prueba.test"); await base.user(u, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.5)"); await base.user(u, "select registrar_push($1, 'p', 'a')", [FCM + "reciente"]);
  codigos = { [FCM + "reciente"]: 410 }; let r = await importar("1,450"); assert.deepEqual([r.caducadas, r.fallidas], [0, 1]); assert.ok((await subs()).includes("reciente"));
  codigos = {}; r = await importar("1,450"); assert.ok(enviados.some((e) => e.endpoint.endsWith("reciente")), "a la siguiente le llega");
  await base.admin("update alertas set ultimo_aviso_en = null, ultimo_precio = null where usuario_id = $1", [u]); await base.admin("update suscripciones_push set creado_en = now() - interval '11 minutes' where usuario_id = $1", [u]);
  codigos = { [FCM + "reciente"]: 410 }; r = await importar("1,450"); assert.equal(r.caducadas, 1, "pasados diez minutos, sí"); codigos = {};
});
test("muchas alertas sin dispositivo no tapan las que sí hay que avisar", async () => {
  await base.admin("insert into auth.users (email) select 'm' || i || '@prueba.test' from generate_series(1, 1200) i");
  await base.admin("insert into alertas (usuario_id, tipo, gasolinera_id, combustible_id, precio_objetivo) select id, 'gasolinera', '1', 'g95', 1.5 from auth.users where email like 'm%'");
  const { rows } = await base.servidor("select * from alertas_a_notificar()"); assert.ok(rows.length < 10, String(rows.length));
});
test("dos ejecuciones a la vez no mandan el mismo aviso dos veces, y un turno abandonado no los para para siempre", async () => {
  await base.admin("delete from auth.users"); const u = await base.usuario("doble@prueba.test"); await base.user(u, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.5)"); await base.user(u, "select registrar_push($1, 'p', 'a')", [FCM + "doble"]);
  enviados = []; demora = 1500; fn.respuesta = lista([1, 2, 3].map((i) => cruda(i, i === 1 ? "1,400" : "1,900")));
  const r = await Promise.all([fn.llamar(), fn.llamar()]); demora = 0; assert.deepEqual(r.map((x) => x.st), [200, 200], JSON.stringify(r)); assert.equal(enviados.length, 1);
  await base.admin("update alertas set ultimo_precio = null, ultimo_aviso_en = null"); await base.servidor("select tomar_turno('avisos', 600)"); enviados = []; assert.match((await fn.llamar()).j.avisos, /otra ejecución/); assert.equal(enviados.length, 0);
  await base.admin("update turnos set hasta = now() - interval '1 second'"); await fn.llamar(); assert.equal(enviados.length, 1); assert.equal(Number((await base.admin("select count(*) from turnos")).rows[0].count), 0, "al acabar lo suelta");
});
