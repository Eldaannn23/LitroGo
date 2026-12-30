// Avisos push DE VERDAD: el servicio de Google (FCM) y Chrome son reales; la base de datos y los precios, de prueba.
// Solo recibe el aviso un Chrome temporal que se crea y se borra aquí. Las claves VAPID se generan en cada ejecución, viven solo
// en memoria y no se escriben en ningún sitio: no sirven para nada más.
//
// Cada etapa dice de quién es el fallo:
//   · Google no registra al navegador, no contesta, da un 429 o un 5xx, o no conoce aún la suscripción → NO COMPROBADA (omitida, con el motivo)
//   · Google acepta el envío pero a Chrome no le llega → NO COMPROBADA
//   · LitroGo no intenta el envío, o Google lo rechaza por cómo está hecho (400, 401, 403, 413: claves, firma o cifrado) → FALLO
//   · le llega a Chrome y LitroGo no lo enseña, no borra la caducada o no la renueva → FALLO
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import webpush from "web-push";
import { servir, contexto, guardado, reenviarA } from "../ayuda/web.mjs";
import { crearBase } from "../ayuda/base.mjs";
import { crearServidor } from "../ayuda/servidor.mjs";
import { arrancarFuncion, cruda, lista, madrid } from "../ayuda/funcion.mjs";
import { culpable, rechazo } from "../ayuda/registro-push.mjs";

const claves = webpush.generateVAPIDKeys(), carpeta = mkdtempSync(join(tmpdir(), "litrogo-push-")), registro = join(carpeta, "chrome.log");
const leerRegistro = () => { try { return readFileSync(registro, "utf8"); } catch { return ""; } };
let base, sb, fn, s, ctx, p, sw, id;
before(async () => {
  base = await crearBase(); sb = await crearServidor(base);
  fn = await arrancarFuncion(sb, { puerto: 8793, red: ",fcm.googleapis.com,jmt17.google.com", env: { VAPID_PUBLIC_KEY: claves.publicKey, VAPID_PRIVATE_KEY: claves.privateKey, VAPID_CONTACTO: "mailto:prueba@example.com" } });
  s = await servir({ "js/config.js": `window.LITROGO_CONFIG = { SUPABASE_URL: "https://prueba.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_clave_inventada_para_pruebas", VAPID_PUBLIC_KEY: "${claves.publicKey}" };` });
  ctx = await chromium.launchPersistentContext(join(carpeta, "perfil"), { channel: "chrome", headless: true, locale: "es-ES", ignoreDefaultArgs: ["--disable-background-networking", "--disable-component-update", "--disable-extensions", "--disable-default-apps"], permissions: ["notifications"], args: ["--enable-logging", "--v=0", "--vmodule=registration_request=1,mcs_client=1", "--log-file=" + registro], env: { ...process.env, CHROME_LOG_FILE: registro } });
  await contexto(ctx, { supabase: reenviarA(sb) }); await guardado(ctx, { prefUbicacion: "no" });
  id = await base.usuario("ana@ejemplo.test"); sb.claves.set("ana@ejemplo.test", { id, contrasena: "clave-de-prueba-1" });
  p = await ctx.newPage(); await p.goto(s.url + "cuenta.html"); await p.waitForSelector("#nube-invitado:not(.oculto)"); await p.fill("#e-correo", "ana@ejemplo.test"); await p.fill("#e-pass", "clave-de-prueba-1"); await p.click('#f-entrar button[type="submit"]'); await p.waitForSelector("#nube-conectado:not(.oculto)");
}, { timeout: 90000 });
after(async () => { await ctx?.close(); fn?.cerrar(); s?.cerrar(); sb?.cerrar(); rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); });

let hace = 60; const importar = async (precio) => { fn.respuesta = lista([cruda(1, precio), cruda(2, "1,900"), cruda(3, "1,900")], madrid(Date.now() - hace-- * 60000)); const r = await fn.llamar(); assert.equal(r.st, 200, JSON.stringify(r.j)); return r.j; };
const uno = async (q) => (await base.admin(q)).rows[0], subs = async () => Number((await uno("select count(*) n from suscripciones_push")).n), rearmar = () => base.admin("update alertas set ultimo_aviso_en = null, ultimo_precio = null");
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
let lista_ = false; // las etapas siguientes necesitan que la anterior se haya podido comprobar
const sigue = (t) => { if (!lista_) { t.skip("NO COMPROBADA: depende de una etapa anterior que no se ha podido comprobar"); return false; } return true; };
/** Google tarda a veces unos segundos en conocer una suscripción nueva; la función no la borra y lo reintenta en la importación siguiente. */
async function enviar(precio) {
  let r; for (let i = 0; i < 8; i++) { r = await importar(precio); if (r.push) return r; assert.equal(r.caducadas, 0, "no se borra una recién hecha"); console.log("   Google aún no conoce la suscripción: se reintenta"); await pausa(2000); }
  return r;
}
/** No ha salido ningún aviso: solo se omite si es seguro que no es culpa de LitroGo. */
const noEnviado = (t) => { const { deFuera, porque } = rechazo(fn.registro()); assert.ok(deFuera, "el aviso no sale, y no es por el servicio de Google: " + porque); t.skip("NO COMPROBADA: Google (FCM) no acepta ahora el envío: " + porque); };
const recibido = async (n) => { for (let i = 0; i < 120; i++) { const v = await sw.evaluate(() => ({ eventos: self.eventos, vistos: self.vistos })); if (v.vistos.length >= n) return v; await pausa(250); } return sw.evaluate(() => ({ eventos: self.eventos, vistos: self.vistos })); };

test("1. Chrome se registra en Google y LitroGo guarda la suscripción", { timeout: 130000 }, async (t) => {
  // Primero solo Chrome y Google, sin LitroGo. A un perfil recién creado Google le contesta a veces PHONE_REGISTRATION_ERROR (lo ha
  // hecho en 3 de 15 intentos), y Chrome no lo repite hasta pasados unos 20 s: por eso se le deja llegar a su segundo y tercer intento.
  assert.equal(await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => "ok"), new Promise((ok) => setTimeout(() => ok("no arranca"), 20000))])), "ok", "el service worker de LitroGo");
  const r = await p.evaluate(async (k) => {
    const reg = await navigator.serviceWorker.ready, t0 = performance.now(), fin = (como, dato) => ({ como, dato, ms: Math.round(performance.now() - t0) });
    return Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }).then((x) => fin("ok", new URL(x.endpoint).host), (e) => fin("error", e.name + ": " + e.message)), new Promise((ok) => setTimeout(() => ok(fin("sin respuesta", "")), 90000))]);
  }, claves.publicKey);
  console.log(`   registro en Google: ${r.como} en ${r.ms} ms · ${culpable(r, leerRegistro())}`);
  if (r.como !== "ok") return t.skip("NO COMPROBADA: " + culpable(r, leerRegistro()));
  // a partir de aquí, si falla es de LitroGo
  assert.equal(await p.evaluate(() => GR.nube.push.activar().then(() => "ok", (e) => e.message)), "ok"); assert.equal(await subs(), 1);
  // se escucha dentro del service worker: getNotifications() sale vacío con Chrome automatizado aunque el aviso se enseñe
  sw = ctx.serviceWorkers()[0]; await sw.evaluate(() => { self.vistos = []; self.eventos = 0; const alLlegar = self.registration.showNotification.bind(self.registration), json = PushMessageData.prototype.json; PushMessageData.prototype.json = function () { self.eventos++; return json.call(this); }; self.registration.showNotification = (a, o) => { self.vistos.push(a + " | " + o.body); return alLlegar(a, o); }; });
  lista_ = true;
});
test("2. se cumple la alerta y el aviso llega de verdad a Chrome", { timeout: 90000 }, async (t) => {
  if (!sigue(t)) return; lista_ = false;
  await importar("1,600"); await base.user(id, "insert into alertas (tipo, gasolinera_id, combustible_id, precio_objetivo) values ('gasolinera', '1', 'g95', 1.5)");
  const r = await enviar("1,450"); if (!r.push) return noEnviado(t); assert.deepEqual([r.avisadas, r.push, r.caducadas, r.fallidas, r.inciertas], [1, 1, 0, 0, 0]);
  const v = await recibido(1); if (!v.eventos) return t.skip("NO COMPROBADA: Google aceptó el envío, pero a Chrome no le ha llegado en 30 s. " + culpable({ como: "ok" }, leerRegistro()));
  assert.equal(v.vistos.length, 1, "ha llegado a Chrome y LitroGo no lo ha enseñado"); assert.match(v.vistos[0], /Bajada de precio \| REPSOL: 1,450 €\/L \(tu objetivo: 1,500 €\/L\)/); console.log("   aviso recibido: " + v.vistos[0]);
  const otra = await importar("1,450"); assert.equal(otra.push, 0, "el mismo precio no se repite"); lista_ = true;
});
test("3. el navegador se da de baja sin avisar: Google la da por caducada y se borra", { timeout: 90000 }, async (t) => {
  if (!sigue(t)) return; lista_ = false;
  await p.evaluate(async () => (await (await navigator.serviceWorker.ready).pushManager.getSubscription()).unsubscribe()); await base.admin("update suscripciones_push set creado_en = now() - interval '1 day'");
  let r; for (let i = 0; i < 15; i++) { await rearmar(); r = await importar("1,450"); if (r.caducadas) break; await pausa(2000); }
  if (!r.caducadas) { if (r.push) return t.skip("NO COMPROBADA: Google sigue aceptando la suscripción 30 s después de anularla: " + JSON.stringify(r)); assert.ok(!/caducado/.test(rechazo(fn.registro()).porque), "Google la da por caducada y LitroGo no la borra"); return noEnviado(t); }
  assert.equal(await subs(), 0); lista_ = true;
});
test("4. LitroGo se vuelve a registrar y el aviso llega a la suscripción nueva", { timeout: 150000 }, async (t) => {
  if (!sigue(t)) return;
  const n = (await sw.evaluate(() => self.vistos.length)), alta = await p.evaluate(() => Promise.race([GR.nube.push.renovar().then(() => "ok", (e) => e.message), new Promise((ok) => setTimeout(() => ok("sin respuesta"), 90000))])); // sola, como al abrir la web: el navegador ya no tiene suscripción
  if (alta !== "ok") { const quien = culpable({ como: alta }, leerRegistro()); assert.match(alta === "sin respuesta" ? quien : alta, /^(fallo de Google|no se llega)|^El servicio de avisos de tu navegador no ha aceptado/, `LitroGo no se registra: ${alta}. ${quien}`); return t.skip(`NO COMPROBADA: ${alta}. ${quien}`); }
  assert.equal(await subs(), 1);
  // el servidor la pierde y la web la renueva sola al abrirse (como mucho una vez al día)
  await base.admin("delete from suscripciones_push"); await p.evaluate(() => localStorage.removeItem("gr_nubePush")); await p.reload(); await p.waitForFunction(() => localStorage.getItem("gr_nubePush")); assert.equal(await subs(), 1, "renovar() la ha vuelto a registrar");
  await rearmar(); const r = await enviar("1,440"); if (!r.push) return noEnviado(t); const v = await recibido(n + 1); if (v.vistos.length === n && v.eventos <= n) return t.skip("NO COMPROBADA: Google aceptó el envío, pero a Chrome no le ha llegado en 30 s"); assert.match(v.vistos.at(-1), /1,440/);
});
