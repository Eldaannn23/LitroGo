// Integración contra un proyecto REAL de Supabase. Sin credenciales NO se ejecuta, y lo dice.
//   SUPABASE_URL, SUPABASE_CLAVE_PUBLICA (sb_publishable_...), SUPABASE_CLAVE_SERVIDOR (sb_secret_...)
// Úsalo en un proyecto de pruebas. Crea dos usuarios temporales (dominio example.com, sin enviar correos) y los borra al acabar.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL: URL_, SUPABASE_CLAVE_PUBLICA: PUB, SUPABASE_CLAVE_SERVIDOR: SEC, SUPABASE_SIMULADO } = process.env;
const skip = !(URL_ && PUB && SEC) && "NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR";
console.log(skip ? "Supabase real: " + skip : SUPABASE_SIMULADO ? "SIMULADO: esto NO prueba un Supabase real, solo que el guion funciona" : "Supabase REAL: " + URL_);

const op = { auth: { persistSession: false, autoRefreshToken: false } }, creados = [];
let admin, anon, ana, beto, ids = [];
const bien = async (q) => { const r = await q; assert.equal(r.error, null, JSON.stringify(r.error)); return r.data; };
const denegado = async (q, que) => { const r = await q; assert.ok(r.error, que + " debería fallar"); assert.match(`${r.error.code} ${r.error.message}`, /42501|permission denied|row-level security|PGRST202|PGRST205/, que); };
const usuario = async () => {
  const email = `litrogo-prueba-${randomUUID()}@example.com`, password = randomUUID() + "aA1";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.equal(error, null, error?.message); creados.push(data.user.id);
  const c = createClient(URL_, PUB, op), e = await c.auth.signInWithPassword({ email, password }); assert.equal(e.error, null, e.error?.message); return Object.assign(c, { id: data.user.id });
};
before(async () => { if (skip) return; admin = createClient(URL_, SEC, op); anon = createClient(URL_, PUB, op); ana = await usuario(); beto = await usuario(); ids = (await bien(anon.from("gasolineras").select("id").limit(11))).map((g) => g.id); });
after(async () => { for (const id of creados) await admin.auth.admin.deleteUser(id).catch(() => {}); });

test("están aplicadas todas las migraciones, en su última versión", { skip }, async () => {
  // no escribe nada: la fecha es imposible y las importaciones no existen
  const f = await admin.rpc("iniciar_importacion", { p_fecha: "2020-01-01T00:00:00Z", p_lotes: 1, p_estaciones: 1, p_precios: 1 }); assert.match(f.error?.message || "", /FECHA_NO_VALIDA/, "falta 20261231000001_revision_independiente.sql");
  const l = await admin.rpc("cargar_lote", { p_importacion: randomUUID(), p_lote: 1, p_datos: [{ id: "1" }] }); assert.match(l.error?.message || "", /IMPORTACION_DESCONOCIDA/);
  const a = await admin.rpc("importar_precios", { p_datos: [], p_fecha: "2020-01-01T00:00:00Z" }); assert.ok(a.error, "sigue la función antigua, que publicaba lote a lote");
  const t = await admin.rpc("tomar_turno", { p_nombre: "prueba-" + randomUUID().slice(0, 8), p_segundos: 1 }); assert.equal(t.error, null, "falta 20270101000001_auditoria_final.sql"); assert.ok(t.data); await bien(admin.from("vehiculos").select("actualizado_en").limit(1));
  const v = await admin.rpc("renovar_turno", { p_nombre: "prueba", p_dueno: randomUUID(), p_segundos: 1 }); assert.equal(v.error, null, "falta 20270102000001_correcciones_finales.sql"); assert.equal(v.data, false, "nadie renueva un turno que no tiene");
  assert.equal((await bien(anon.from("combustibles").select("id"))).length, 10, "falta semillas.sql"); await bien(admin.from("suscripciones_push").select("id").limit(1)); await bien(admin.from("alertas").select("id").limit(1));
});
test("quitar un vehículo conserva sus repostajes", { skip }, async () => {
  const v = await bien(beto.from("vehiculos").insert({ marca: "Seat", modelo: "León", combustible_id: "g95" }).select("id").single());
  const r = await bien(beto.from("repostajes").insert({ vehiculo_id: v.id, combustible_id: "g95", litros: 10, precio_litro: 1.5, importe_total: 15 }).select("id").single());
  await bien(beto.from("vehiculos").delete().eq("id", v.id)); assert.deepEqual(await bien(beto.from("repostajes").select("id, vehiculo_id")), [{ id: r.id, vehiculo_id: null }]); await bien(beto.from("repostajes").delete().eq("id", r.id));
});
test("los precios publicados son todos de la misma importación y recientes", { skip }, async (t) => {
  const p = await bien(anon.from("precios_actuales").select("fecha_ministerio").order("fecha_ministerio", { ascending: false }).limit(1)); if (!p.length) return t.skip("NO EJECUTADA: la base no tiene precios; ejecuta antes la función importar-precios");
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
test("cada usuario solo ve, cambia y borra lo suyo", { skip }, async (t) => {
  await bien(ana.from("vehiculos").insert({ marca: "Seat", modelo: "Ibiza", combustible_id: "g95" }));
  await bien(ana.from("repostajes").insert({ combustible_id: "g95", litros: 10, precio_litro: 1.5, importe_total: 15 }));
  for (const x of ["vehiculos", "repostajes"]) {
    assert.equal((await bien(ana.from(x).select("*"))).length, 1); assert.equal((await bien(beto.from(x).select("*"))).length, 0, x);
    await bien(beto.from(x).delete().eq("usuario_id", ana.id)); assert.equal((await bien(ana.from(x).select("*"))).length, 1, "Beto ha borrado " + x);
  }
  await denegado(beto.from("vehiculos").insert({ usuario_id: ana.id, marca: "X", modelo: "Y", combustible_id: "g95" }), "crear a nombre de otro");
  if (ids.length < 11) return t.diagnostic("Límite de favoritos NO comprobado: hacen falta 11 gasolineras importadas");
  for (const id of ids.slice(0, 10)) await bien(ana.from("favoritos").insert({ gasolinera_id: id }));
  const r = await ana.from("favoritos").insert({ gasolinera_id: ids[10] }); assert.match(r.error?.message || "", /LIMITE_PLAN/); assert.equal((await bien(beto.from("favoritos").select("*"))).length, 0);
});
test("exportar trae solo lo propio y borrar la cuenta lo borra todo", { skip }, async () => {
  const x = JSON.stringify(await bien(ana.rpc("exportar_mis_datos"))); assert.ok(x.includes("Ibiza")); assert.ok(!JSON.stringify(await bien(beto.rpc("exportar_mis_datos"))).includes("Ibiza"));
  await bien(ana.from("alertas").insert({ tipo: "zona", lat: 40.4, lon: -3.7, radio_km: 5, combustible_id: "g95", precio_objetivo: 1 })); assert.equal((await bien(admin.from("alertas").select("id").eq("usuario_id", ana.id))).length, 1);
  await bien(ana.rpc("borrar_mi_cuenta")); const { data } = await admin.auth.admin.getUserById(ana.id); assert.equal(data?.user ?? null, null);
  assert.equal((await bien(admin.from("alertas").select("id").eq("usuario_id", ana.id))).length, 0);
});
