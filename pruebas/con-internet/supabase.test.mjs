// Integración contra un proyecto REAL de Supabase. Sin credenciales NO se ejecuta, y lo dice.
//   SUPABASE_URL, SUPABASE_CLAVE_PUBLICA (sb_publishable_...), SUPABASE_CLAVE_SERVIDOR (sb_secret_...)
// Solo en un proyecto de PRUEBAS, y lo comprueba antes de escribir nada: se niega si es el de la web (js/config.js) o si tiene alguna
// cuenta que no sea de estas pruebas. Crea usuarios temporales (dominio example.com, sin enviar correos), no toca los datos de nadie
// más, y la última prueba comprueba que no ha quedado nada. Nunca escribe la dirección ni las claves.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL: URL_, SUPABASE_CLAVE_PUBLICA: PUB, SUPABASE_CLAVE_SERVIDOR: SEC, SUPABASE_SIMULADO } = process.env;
const skip = !(URL_ && PUB && SEC) && "NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR";
console.log(skip ? "Supabase real: " + skip : SUPABASE_SIMULADO ? "SIMULADO: esto NO prueba un Supabase real, solo que el guion funciona" : "Supabase REAL");

const DE_PRUEBA = /^litrogo-prueba-[0-9a-f-]{36}@example\.com$/;
/** Por qué no se puede usar este proyecto, o null. Mientras haya un motivo no escribe nada. */
async function motivoParaNoUsarlo() {
  if (!SUPABASE_SIMULADO && !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(URL_)) return "SUPABASE_URL no es la dirección de un proyecto de Supabase";
  const host = (u) => { try { return new URL(u).host; } catch { return ""; } }, web = process.env.SUPABASE_WEB || readFileSync(new URL("../../js/config.js", import.meta.url), "utf8").match(/SUPABASE_URL: "([^"]*)"/)?.[1];
  if (host(web) === host(URL_)) return "es el proyecto de la web publicada (js/config.js)";
  if (!/^sb_secret_|^eyJ/.test(SEC) && !SUPABASE_SIMULADO) return "SUPABASE_CLAVE_SERVIDOR no es una clave de servidor";
  let ajenas = 0; const restos = []; for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 }); if (error) throw new Error("no se pueden mirar las cuentas del proyecto: " + error.message);
    ajenas += data.users.filter((u) => !DE_PRUEBA.test(u.email || "")).length; restos.push(...data.users.filter((u) => DE_PRUEBA.test(u.email || "") && Date.parse(u.created_at) < Date.now() - 3600000).map((u) => u.id)); if (data.users.length < 200) break;
  }
  // de una ejecución que se cortó antes de limpiar (de hace más de una hora: las de ahora pueden ser de otra en marcha)
  if (!ajenas) for (const id of restos) { const { error } = await admin.auth.admin.deleteUser(id); if (error) throw new Error("no se puede borrar un usuario de una prueba anterior: " + error.message); }
  return ajenas ? `tiene ${ajenas} cuentas que no son de estas pruebas. Usa un proyecto sin usuarios, o borra tú las tuyas de probar` : null;
}
const op = { auth: { persistSession: false, autoRefreshToken: false } }, creados = [];
let turno, admin, anon, ana, beto, ids = [];
const bien = async (q) => { const r = await q; assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const denegado = async (q, que) => { const r = await q; assert.ok(r.error, que + " debería fallar"); assert.match(`${r.error.code} ${r.error.message}`, /42501|permission denied|row-level security|PGRST202|PGRST205/, que); };
const usuario = async () => {
  const email = `litrogo-prueba-${randomUUID()}@example.com`, password = randomUUID() + "aA1";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.equal(error, null, error?.message); creados.push(data.user.id);
  const c = createClient(URL_, PUB, op), e = await c.auth.signInWithPassword({ email, password }); assert.equal(e.error, null, e.error?.message); return Object.assign(c, { id: data.user.id });
};
before(async () => { if (skip) return; admin = createClient(URL_, SEC, op); const no = await motivoParaNoUsarlo(); if (no) { admin = null; throw new Error("NO EJECUTADA, y no se ha tocado nada: " + no); } anon = createClient(URL_, PUB, op); ana = await usuario(); beto = await usuario(); ids = (await bien(anon.from("gasolineras").select("id").limit(11))).map((g) => g.id); });
/** Borra lo que se ha creado aquí y devuelve lo que no se haya podido borrar. */
async function limpiar() {
  if (!admin) return []; const quedan = [];
  for (const id of creados) {
    const b = await admin.auth.admin.deleteUser(id).catch((error) => ({ error })), v = await admin.auth.admin.getUserById(id).catch((error) => ({ error }));
    if (v.data?.user || v.error?.status !== 404) quedan.push(`usuario ${id}: ${b.error?.message || v.error?.message || "sigue existiendo"}`);
  }
  if (turno) { const { error } = await admin.rpc("soltar_turno", { p_nombre: turno.nombre, p_dueno: turno.dueno }); if (error) quedan.push(`turno ${turno.nombre}: ${error.message}`); else turno = null; }
  return quedan;
}
after(async () => { const quedan = await limpiar(); if (quedan.length) throw new Error("han quedado datos de prueba sin borrar: " + quedan.join(" · ")); });

test("están aplicadas todas las migraciones, en su última versión", { skip }, async () => {
  // no escribe nada: la fecha es imposible y las importaciones no existen
  const f = await admin.rpc("iniciar_importacion", { p_fecha: "2020-01-01T00:00:00Z", p_lotes: 1, p_estaciones: 1, p_precios: 1 }); assert.match(f.error?.message || "", /FECHA_NO_VALIDA/, "falta 20261231000001_revision_independiente.sql");
  const l = await admin.rpc("cargar_lote", { p_importacion: randomUUID(), p_lote: 1, p_datos: [{ id: "1" }] }); assert.match(l.error?.message || "", /IMPORTACION_DESCONOCIDA/);
  const a = await admin.rpc("importar_precios", { p_datos: [], p_fecha: "2020-01-01T00:00:00Z" }); assert.ok(a.error, "sigue la función antigua, que publicaba lote a lote");
  const nombre = "prueba-" + randomUUID().slice(0, 8), t = await admin.rpc("tomar_turno", { p_nombre: nombre, p_segundos: 1 }); assert.equal(t.error, null, "falta 20270101000001_auditoria_final.sql"); assert.ok(t.data); turno = { nombre, dueno: t.data }; await bien(admin.from("vehiculos").select("actualizado_en").limit(1));
  const v = await admin.rpc("renovar_turno", { p_nombre: "prueba", p_dueno: randomUUID(), p_segundos: 1 }); assert.equal(v.error, null, "falta 20270102000001_correcciones_finales.sql"); assert.equal(v.data, false, "nadie renueva un turno que no tiene");
  assert.equal((await bien(anon.from("combustibles").select("id"))).length, 10, "falta semillas.sql"); await bien(admin.from("suscripciones_push").select("id").limit(1)); await bien(admin.from("alertas").select("id").limit(1));
});
test("quitar un vehículo conserva sus repostajes", { skip }, async () => {
  const v = await bien(beto.from("vehiculos").insert({ marca: "Seat", modelo: "León", combustible_id: "g95" }).select("id").single());
  const r = await bien(beto.from("repostajes").insert({ vehiculo_id: v.id, combustible_id: "g95", litros: 10, precio_litro: 1.5, importe_total: 15 }).select("id").single());
  await bien(beto.from("vehiculos").delete().eq("id", v.id)); assert.deepEqual(await bien(beto.from("repostajes").select("id, vehiculo_id")), [{ id: r.id, vehiculo_id: null }]); await bien(beto.from("repostajes").delete().eq("id", r.id));
});
test("los precios publicados son todos de la misma importación y recientes", { skip }, async (t) => {
  const p = await bien(anon.from("precios_actuales").select("fecha_ministerio").order("fecha_ministerio", { ascending: false }).limit(1)); if (!p.length) return t.skip("NO COMPROBADA: la base no tiene precios; ejecuta antes la función importar-precios");
  const vieja = await bien(anon.from("precios_actuales").select("fecha_ministerio").order("fecha_ministerio", { ascending: true }).limit(1)); assert.equal(p[0].fecha_ministerio, vieja[0].fecha_ministerio, "hay fechas mezcladas");
  assert.ok(Date.now() - Date.parse(p[0].fecha_ministerio) < 24 * 3600000, "precios de " + p[0].fecha_ministerio);
});
test("un visitante no lee datos privados ni usa funciones del servidor; un usuario tampoco", { skip }, async () => {
  for (const x of ["perfiles", "vehiculos", "favoritos", "repostajes", "alertas", "opiniones", "suscripciones_push", "importaciones", "importaciones_en_curso", "importaciones_lotes", "registro_opiniones", "turnos", "avisos_en_curso"]) await denegado(anon.from(x).select("*").limit(1), x);
  for (const c of [anon, ana]) for (const [f, a] of [["iniciar_importacion", { p_fecha: new Date().toISOString(), p_lotes: 1, p_estaciones: 1, p_precios: 1 }], ["publicar_importacion", { p_importacion: randomUUID() }], ["alertas_a_notificar", {}], ["rearmar_alertas", {}], ["tomar_turno", { p_nombre: "avisos", p_segundos: 60 }], ["soltar_turno", { p_nombre: "avisos", p_dueno: randomUUID() }], ["renovar_turno", { p_nombre: "avisos", p_dueno: randomUUID(), p_segundos: 60 }],
    ["reservar_avisos", { p_dueno: randomUUID(), p_avisos: [], p_segundos: 60 }], ["cerrar_aviso", { p_dueno: randomUUID(), p_alerta: randomUUID(), p_enviado: true }]]) await denegado(c.rpc(f, a), f);
  await denegado(ana.from("perfiles").update({ tipo_cuenta: "premium" }).eq("id", ana.id), "hacerse premium");
  await denegado(ana.from("precios_actuales").update({ precio: 0.5 }).eq("combustible_id", "g95"), "cambiar precios");
});
test("cada usuario solo ve, cambia y borra lo suyo", { skip }, async () => {
  await bien(ana.from("vehiculos").insert({ marca: "Seat", modelo: "Ibiza", combustible_id: "g95" }));
  await bien(ana.from("repostajes").insert({ combustible_id: "g95", litros: 10, precio_litro: 1.5, importe_total: 15 }));
  for (const x of ["vehiculos", "repostajes"]) {
    assert.equal((await bien(ana.from(x).select("*"))).length, 1); assert.equal((await bien(beto.from(x).select("*"))).length, 0, x);
    await bien(beto.from(x).delete().eq("usuario_id", ana.id)); assert.equal((await bien(ana.from(x).select("*"))).length, 1, "Beto ha borrado " + x);
  }
  await denegado(beto.from("vehiculos").insert({ usuario_id: ana.id, marca: "X", modelo: "Y", combustible_id: "g95" }), "crear a nombre de otro");
});
test("el límite de favoritos de la cuenta gratuita", { skip }, async (t) => {
  if (ids.length < 11) return t.skip("NO COMPROBADA: hacen falta 11 gasolineras; ejecuta antes la función importar-precios");
  for (const id of ids.slice(0, 10)) await bien(ana.from("favoritos").insert({ gasolinera_id: id }));
  const r = await ana.from("favoritos").insert({ gasolinera_id: ids[10] }); assert.match(r.error?.message || "", /LIMITE_PLAN/); assert.equal((await bien(beto.from("favoritos").select("*"))).length, 0);
});
test("exportar trae solo lo propio y borrar la cuenta lo borra todo", { skip }, async () => {
  const x = JSON.stringify(await bien(ana.rpc("exportar_mis_datos"))); assert.ok(x.includes("Ibiza")); assert.ok(!JSON.stringify(await bien(beto.rpc("exportar_mis_datos"))).includes("Ibiza"));
  await bien(ana.from("alertas").insert({ tipo: "zona", lat: 40.4, lon: -3.7, radio_km: 5, combustible_id: "g95", precio_objetivo: 1 })); assert.equal((await bien(admin.from("alertas").select("id").eq("usuario_id", ana.id))).length, 1);
  await bien(ana.rpc("borrar_mi_cuenta")); const { data } = await admin.auth.admin.getUserById(ana.id); assert.equal(data?.user ?? null, null);
  assert.equal((await bien(admin.from("alertas").select("id").eq("usuario_id", ana.id))).length, 0);
});
test("no queda ningún dato de prueba en el proyecto", { skip }, async () => {
  assert.equal(creados.length, 2); assert.deepEqual(await limpiar(), []);
  for (const x of ["alertas", "suscripciones_push"]) assert.equal((await bien(admin.from(x).select("id").in("usuario_id", creados))).length, 0, x);
});
