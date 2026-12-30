// Registro, entrada, salida y recuperación de contraseña con la librería oficial de Supabase en Chrome.
// El servidor de cuentas es SIMULADO: no se envía ningún correo ni se usa un proyecto real.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { servir, abrirChrome, contexto, vigilar, guardado, SOL, reenviarA } from "./ayuda/web.mjs";
import { crearBase, estacion } from "./ayuda/base.mjs";
import { crearServidor } from "./ayuda/servidor.mjs";

let s, nav, base, sb;
before(async () => { [s, nav, base] = await Promise.all([servir(), abrirChrome(), crearBase()]); sb = await crearServidor(base); await base.importar(Array.from({ length: 12 }, (_, i) => estacion(i + 1))); }, { timeout: 60000 });
after(async () => { await nav?.close(); s?.cerrar(); sb?.cerrar(); });

const CLAVE = "clave-de-prueba-1", CLAVE2 = "otra-clave-22";
const abrir = async (ruta = "cuenta.html") => { const ctx = await contexto(nav, { supabase: reenviarA(sb) }); await guardado(ctx, { prefUbicacion: "no", ultimoOrigen: { ...SOL, nombre: "Sol" } }); const p = await ctx.newPage(); p.errores = vigilar(p); await p.goto(s.url + ruta); return p; };
const msg = (p, t) => p.locator("#nube-msg").filter({ hasText: t }).waitFor();
const registro = async (p, correo, c1 = CLAVE, c2 = c1, acepta = true) => { await p.waitForSelector("#nube-invitado:not(.oculto)"); await p.click('[data-nube-tab="registro"]'); await p.fill("#r-nombre", "Ana"); await p.fill("#r-correo", correo); await p.fill("#r-pass", c1); await p.fill("#r-pass2", c2); await p.setChecked("#r-acepto", acepta); await p.click('#f-registro button[type="submit"]'); };
const entrar = async (p, correo, c = CLAVE) => { await p.waitForSelector("#nube-invitado:not(.oculto)"); await p.click('[data-nube-tab="entrar"]'); await p.fill("#e-correo", correo); await p.fill("#e-pass", c); await p.click('#f-entrar button[type="submit"]'); };
const dentro = (p) => p.waitForSelector("#nube-conectado:not(.oculto)"), fuera = (p) => p.waitForSelector("#nube-invitado:not(.oculto)");

describe("cuentas", () => {
  it("registro: valida, exige aceptar la privacidad, pide confirmar el correo y rechaza repetidos", async () => {
    const p = await abrir(); await registro(p, "no-es-correo"); await msg(p, "correo válido"); await registro(p, "ana@ejemplo.test", "corta1"); await msg(p, "al menos 8");
    await registro(p, "ana@ejemplo.test", CLAVE, "distinta-99"); await msg(p, "no coinciden"); await registro(p, "ana@ejemplo.test", CLAVE, CLAVE, false); await msg(p, "aceptar la política"); assert.equal(sb.claves.size, 0);
    sb.estado.confirmar = true; await registro(p, "ana@ejemplo.test"); await msg(p, "Pulsa el enlace para confirmar"); assert.equal(await p.locator("#nube-conectado.oculto").count(), 1);
    await entrar(p, "ana@ejemplo.test"); await msg(p, "no has confirmado"); sb.claves.get("ana@ejemplo.test").pendiente = false; sb.estado.confirmar = false;
    await registro(p, "ana@ejemplo.test"); await msg(p, "Ya existe una cuenta"); assert.deepEqual(p.errores, []); await p.context().close();
  });
  it("entrar, seguir dentro al recargar, y salir", async () => {
    const p = await abrir(); await entrar(p, "ana@ejemplo.test", "mal-mal-11"); await msg(p, "incorrectos"); await entrar(p, "ana@ejemplo.test"); await dentro(p); await p.reload(); await dentro(p);
    await p.click("#nube-salir"); await p.waitForFunction(() => !localStorage.getItem("litrogo-sesion")); await fuera(p); assert.deepEqual(p.errores, []); await p.context().close();
  });
  it("recuperar la contraseña: pide el enlace, lo abre, cambia la clave y la vieja deja de valer", async () => {
    const p = await abrir(); await fuera(p); await p.click('[data-nube-tab="recuperar"]'); await p.fill("#o-correo", "ana@ejemplo.test"); await p.click('#f-recuperar button[type="submit"]'); await msg(p, "Si existe una cuenta"); assert.ok(sb.peticiones.includes("POST /auth/v1/recover"));
    const t = sb.sesion(sb.claves.get("ana@ejemplo.test").id, "ana@ejemplo.test");
    await p.goto(s.url + "privacidad.html"); await p.goto(`${s.url}cuenta.html#access_token=${t.access_token}&expires_in=3600&expires_at=${t.expires_at}&refresh_token=${t.refresh_token}&token_type=bearer&type=recovery`);
    await p.waitForSelector("#f-nueva:not(.oculto)"); assert.ok(!(await p.evaluate(() => location.hash)).includes("access_token"), "la clave de acceso no se queda en la dirección");
    await p.fill("#n-pass", CLAVE2); await p.fill("#n-pass2", CLAVE2); await p.click('#f-nueva button[type="submit"]'); await p.locator(".toast").filter({ hasText: "Contraseña cambiada" }).waitFor();
    const q = await abrir(); await entrar(q, "ana@ejemplo.test"); await msg(q, "incorrectos"); await entrar(q, "ana@ejemplo.test", CLAVE2); await dentro(q); assert.deepEqual([p.errores, q.errores], [[], []]); await p.context().close(); await q.context().close();
  });
  it("un enlace caducado se explica", async () => {
    const p = await abrir("cuenta.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"); await msg(p, "ha caducado"); await p.context().close();
  });
  it("salir con datos que no se han podido subir avisa antes de borrarlos", async () => {
    const p = await abrir(); await entrar(p, "ana@ejemplo.test", CLAVE2); await dentro(p); await p.evaluate(() => GR.nube.sincronizar()); sb.estado.caido = true;
    await p.evaluate(() => GR.favoritos.alternar({ id: "7", rotulo: "M", direccion: "C", municipio: "Madrid", idMunicipio: "4354", lat: 40.4, lon: -3.7, precios: {} }));
    let texto = ""; p.once("dialog", (d) => { texto = d.message(); d.dismiss(); }); await p.click("#nube-salir"); await p.locator("#nube-msg2").filter({ hasText: "No has salido" }).waitFor(); assert.match(texto, /Si sales ahora se perderá/);
    assert.equal(await p.evaluate(() => GR.favoritos.todos().length), 1); sb.estado.caido = false; await p.evaluate(() => GR.nube.sincronizar()); await p.click("#nube-salir"); await p.waitForFunction(() => !localStorage.getItem("litrogo-sesion"));
    assert.equal(Number((await base.admin("select count(*) from favoritos")).rows[0].count), 1); await p.context().close();
  });
});
