// Que ningún informe pueda dar por aprobado lo que no lo está, y que la prueba de avisos culpe a quien toca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { frase, ORDENES } from "./informe.mjs";
import { culpable } from "./ayuda/registro-push.mjs";
const sal = (p, f, s, c = 0, x = 0) => `ℹ pass ${p}\nℹ fail ${f}\nℹ cancelled ${c}\nℹ skipped ${s}\nSALIDA ${x}\n`;

test("informe: solo es aprobado lo que ha terminado, sin fallos y sin omitidas", () => {
  assert.equal(frase(sal(4, 0, 0)), "**4 aprobadas, 0 fallos, 0 omitidas**"); assert.equal(frase("SALIDA 0\n"), "**Correcto**");
  assert.match(frase(sal(0, 0, 1)), /NO COMPROBADA: 1 omitidas/); assert.match(frase(sal(3, 0, 1)), /NO COMPROBADA/); assert.match(frase(sal(3, 1, 0, 0, 1)), /FALLO: 1/); assert.match(frase(sal(3, 0, 0, 2, 1)), /FALLO: 2/);
  assert.match(frase(sal(4, 0, 0, 0, 1)), /FALLO/); for (const x of ["", undefined, sal(0, 0, 0)]) assert.equal(frase(x), "**NO EJECUTADA**"); assert.match(frase("a medias"), /FALLO \(?|no ha terminado/); assert.match(frase("SALIDA 1"), /FALLO/);
});
test("RESULTADOS.md: cada fila dice lo mismo que su detalle", () => {
  const md = readFileSync(new URL("./RESULTADOS.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  for (const [, orden] of ORDENES) {
    const fila = md.split("\n").find((l) => l.startsWith(`| \`${orden}\` |`)); assert.ok(fila, "falta " + orden);
    const d = md.split(`\n### ${orden}\n\n\`\`\`\n`)[1]?.split("\n```")[0] || ""; assert.equal(fila.split(" | ")[1], frase(d), orden);
  }
});
test("avisos: distingue entre Google, la red y el navegador", () => {
  const g = "Registration response error message: PHONE_REGISTRATION_ERROR\nDelaying GCM registration of app: x for 20500 milliseconds";
  assert.match(culpable({ como: "error" }, g), /^fallo de Google.*PHONE_REGISTRATION_ERROR.*21 s/); assert.match(culpable({ como: "ok" }, g), /después lo ha aceptado/); assert.equal(culpable({ como: "ok" }, ""), "sin incidencias");
  assert.match(culpable({ como: "error" }, "net::ERR_NAME_NOT_RESOLVED"), /no se llega.*NAME_NOT_RESOLVED/); assert.match(culpable({ como: "error", dato: "NotAllowedError: x" }, g.split("\n")[1]), /^fallo del navegador: NotAllowedError/); assert.match(culpable({ como: "nada" }, ""), /navegador: no contesta/);
});
test("service worker: una bajada nueva vuelve a sonar; el mismo aviso repetido, no; y solo se abren páginas de LitroGo", async () => {
  const ev = {}, vistos = []; const espera = (e) => new Promise((ok) => ev[e.tipo]({ ...e, waitUntil: (p) => Promise.resolve(p).then(ok) }));
  let abierta; const self = { addEventListener: (t, f) => (ev[t] = f), registration: { scope: "https://x.es/LitroGo/", getNotifications: async ({ tag }) => vistos.filter((n) => n.tag === tag).slice(-1), showNotification: async (t, o) => { vistos.push(o); } }, clients: { matchAll: async () => [], openWindow: async (u) => (abierta = u) } };
  vm.runInNewContext(readFileSync(new URL("../sw.js", import.meta.url), "utf8"), { self, URL, caches: {}, location: { origin: "https://x.es" }, console });
  const push = (d) => espera({ tipo: "push", data: { json: () => d } }), a = { titulo: "Bajada", etiqueta: "alerta-1", url: "alertas.html" };
  await push({ ...a, texto: "1,40" }); await push({ ...a, texto: "1,40" }); await push({ ...a, texto: "1,35" }); await push({ ...a, etiqueta: "alerta-2", texto: "1,35" }); assert.deepEqual(vistos.map((n) => n.renotify), [true, false, true, true]);
  await espera({ tipo: "push", data: { json: () => { throw new Error("no es JSON"); } } }); assert.equal(vistos.length, 5, "un aviso ilegible también enseña algo: Chrome lo exige"); assert.equal(vistos[4].tag, undefined);
  for (const [url, va] of [["repostajes.html", "https://x.es/LitroGo/repostajes.html"], ["https://malo.es/", "https://x.es/LitroGo/alertas.html"], ["javascript:alert(1)", "https://x.es/LitroGo/alertas.html"]]) { await espera({ tipo: "notificationclick", notification: { close() {}, data: { url } } }); assert.equal(abierta, va); }
});
