// Avisos push DE VERDAD: el servicio de Google (FCM) y Chrome son reales; la base de datos y los precios, de prueba.
// Solo recibe el aviso un Chrome temporal que se crea y se borra aquí. Claves VAPID de usar y tirar.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import webpush from "web-push";
import { servir, contexto, guardado, reenviarA } from "../ayuda/web.mjs";
import { crearBase } from "../ayuda/base.mjs";
import { crearServidor } from "../ayuda/servidor.mjs";
import { arrancarFuncion, cruda, lista, madrid } from "../ayuda/funcion.mjs";

const claves = webpush.generateVAPIDKeys(), carpeta = mkdtempSync(join(tmpdir(), "litrogo-push-"));
let base, sb, fn, s, ctx;
before(async () => {
  base = await crearBase(); sb = await crearServidor(base);
  fn = await arrancarFuncion(sb, { puerto: 8793, red: ",fcm.googleapis.com,jmt17.google.com", env: { VAPID_PUBLIC_KEY: claves.publicKey, VAPID_PRIVATE_KEY: claves.privateKey, VAPID_CONTACTO: "mailto:prueba@example.com" } });
  s = await servir({ "js/config.js": `window.LITROGO_CONFIG = { SUPABASE_URL: "https://prueba.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_clave_inventada_para_pruebas", VAPID_PUBLIC_KEY: "${claves.publicKey}" };` });
  ctx = await chromium.launchPersistentContext(carpeta, { channel: "chrome", headless: true, locale: "es-ES", ignoreDefaultArgs: ["--disable-background-networking", "--disable-component-update", "--disable-extensions", "--disable-default-apps"], permissions: ["notifications"] });
  await contexto(ctx, { supabase: reenviarA(sb) }); await guardado(ctx, { prefUbicacion: "no" });
}, { timeout: 60000 });
after(async () => { await ctx?.close(); fn?.cerrar(); s?.cerrar(); sb?.cerrar(); rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); });

let hace = 30; const importar = async (precio) => { fn.respuesta = lista([cruda(1, precio), cruda(2, "1,900"), cruda(3, "1,900")], madrid(Date.now() - hace-- * 60000)); const r = await fn.llamar(); assert.equal(r.st, 200, JSON.stringify(r.j)); return r.j; };
test("alerta → aviso real en Chrome → suscripción caducada real que se limpia → la web se vuelve a registrar", { timeout: 60000 }, async (t) => {
  await importar("1,600"); const id = await base.usuario("ana@ejemplo.test"); sb.claves.set("ana@ejemplo.test", { id, contrasena: "clave-de-prueba-1" });
  const p = await ctx.newPage(); await p.goto(s.url + "cuenta.html"); await p.waitForSelector("#nube-invitado:not(.oculto)"); await p.fill("#e-correo", "ana@ejemplo.test"); await p.fill("#e-pass", "clave-de-prueba-1"); await p.click('#f-entrar button[type="submit"]'); await p.waitForSelector("#nube-conectado:not(.oculto)");
  const alta = await p.evaluate(() => Promise.race([GR.nube.push.activar().then(() => "ok", (e) => e.message), new Promise((r) => setTimeout(() => r("tiempo agotado"), 25000))]));
  if (alta !== "ok") return t.skip("NO COMPROBADA: Chrome no ha podido registrarse en el servicio de avisos (" + alta + ")");
  await base.user(id, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.5)");
  // se escucha dentro del service worker: getNotifications() sale vacío con Chrome automatizado aunque el aviso se enseñe
  const sw = ctx.serviceWorkers()[0]; await sw.evaluate(() => { self.vistos = []; const mostrar = registration.showNotification.bind(registration); registration.showNotification = (t, o) => { self.vistos.push(t + " | " + o.body); return mostrar(t, o); }; });
  let r = await importar("1,450");
  // Google tarda a veces unos segundos en conocer una suscripción nueva: la función no la borra y lo reintenta en la siguiente importación
  for (let i = 0; i < 5 && !r.push; i++) { assert.equal(r.caducadas, 0); console.log("   Google aún no conoce la suscripción; se reintenta"); await new Promise((ok) => setTimeout(ok, 2000)); r = await importar("1,450"); }
  assert.deepEqual([r.push, r.caducadas, r.fallidas], [1, 0, 0], fn.registro());
  let aviso = null; for (let i = 0; i < 80 && !aviso; i++) { aviso = await sw.evaluate(() => self.vistos[0] || null); if (!aviso) await new Promise((ok) => setTimeout(ok, 250)); }
  assert.match(aviso || "no ha llegado en 20 s", /Bajada de precio \| REPSOL: 1,450/); console.log("   aviso recibido: " + aviso);
  // el navegador se da de baja sin decírselo al servidor: Google contesta 404/410 y se borra
  await p.evaluate(async () => (await (await navigator.serviceWorker.ready).pushManager.getSubscription()).unsubscribe()); await base.admin("update alertas set ultimo_aviso_en = null, ultimo_precio = null"); await base.admin("update suscripciones_push set creado_en = now() - interval '1 day'");
  for (let i = 0; i < 6; i++) { r = await importar("1,450"); if (r.caducadas) break; await base.admin("update alertas set ultimo_aviso_en = null, ultimo_precio = null"); await new Promise((ok) => setTimeout(ok, 1500)); }
  assert.equal(r.caducadas, 1, "FCM no la ha dado por caducada: " + JSON.stringify(r)); assert.equal(Number((await base.admin("select count(*) from suscripciones_push")).rows[0].count), 0);
  assert.equal(await p.evaluate(() => GR.nube.push.activar().then(() => "ok", (e) => e.message)), "ok"); await base.admin("delete from suscripciones_push");
  await p.evaluate(() => localStorage.removeItem("gr_nubePush")); await p.reload(); await p.waitForFunction(() => localStorage.getItem("gr_nubePush"));
  assert.equal(Number((await base.admin("select count(*) from suscripciones_push")).rows[0].count), 1, "renovar() la ha vuelto a registrar");
});
