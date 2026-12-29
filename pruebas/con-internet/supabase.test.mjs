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

test("los precios publicados son todos de la misma importación y recientes", { skip }, async (t) => {
  const p = await bien(anon.from("precios_actuales").select("fecha_ministerio").order("fecha_ministerio", { ascending: false }).limit(1)); if (!p.length) return t.skip("NO EJECUTADA: la base no tiene precios; ejecuta antes la función importar-precios");
  const vieja = await bien(anon.from("precios_actuales").select("fecha_ministerio").order("fecha_ministerio", { ascending: true }).limit(1)); assert.equal(p[0].fecha_ministerio, vieja[0].fecha_ministerio, "hay fechas mezcladas");
  assert.ok(Date.now() - Date.parse(p[0].fecha_ministerio) < 24 * 3600000, "precios de " + p[0].fecha_ministerio);
});
test("un visitante no lee datos privados ni usa funciones del servidor; un usuario tampoco", { skip }, async () => {
  for (const x of ["perfiles", "vehiculos", "favoritos", "repostajes", "alertas", "opiniones", "suscripciones_push", "importaciones", "importaciones_en_curso", "importaciones_lotes", "registro_opiniones"]) await denegado(anon.from(x).select("*").limit(1), x);
  for (const c of [anon, ana]) for (const [f, a] of [["iniciar_importacion", { p_fecha: new Date().toISOString(), p_lotes: 1, p_estaciones: 1 }], ["publicar_importacion", { p_importacion: randomUUID() }], ["alertas_a_notificar", {}], ["rearmar_alertas", {}]]) await denegado(c.rpc(f, a), f);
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
  await bien(ana.rpc("borrar_mi_cuenta")); const { data } = await admin.auth.admin.getUserById(ana.id); assert.equal(data?.user ?? null, null);
  assert.equal((await bien(admin.from("vehiculos").select("*").eq("usuario_id", ana.id))).length, 0);
});
