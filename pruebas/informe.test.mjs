// Que ningún informe pueda dar por aprobado lo que no lo está, y que la prueba de avisos culpe a quien toca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { contar, estado, frase, huella, incoherencias, noVale, vulnerabilidades, ORDENES } from "./informe.mjs";
import { culpable, rechazo } from "./ayuda/registro-push.mjs";
const sal = (p, f, s, c = 0, x = 0) => `ℹ pass ${p}\nℹ fail ${f}\nℹ cancelled ${c}\nℹ skipped ${s}\nSALIDA ${x}\n`;

test("informe: solo es aprobado lo que ha terminado, sin fallos y sin omitidas", () => {
  assert.equal(frase(sal(4, 0, 0)), "**4 aprobadas, 0 fallos, 0 omitidas**"); assert.equal(frase("SALIDA 0\n"), "**Correcto**");
  assert.match(frase(sal(0, 0, 1)), /NO COMPROBADA: 1 omitidas/); assert.match(frase(sal(3, 0, 1)), /NO COMPROBADA/); assert.match(frase(sal(3, 1, 0, 0, 1)), /FALLO: 1/); assert.match(frase(sal(3, 0, 0, 2, 1)), /^\*\*CANCELADA: 2/); assert.match(frase(sal(3, 1, 0, 2, 1)), /FALLO: 1 fallos.*2 canceladas/); assert.match(frase("ℹ pass 3\nSALIDA 0"), /FALLO/, "sin todos los totales no se sabe");
  assert.match(frase(sal(4, 0, 0, 0, 1)), /FALLO/); for (const x of ["", undefined, sal(0, 0, 0)]) assert.equal(frase(x), "**NO EJECUTADA**"); assert.match(frase("a medias"), /FALLO \(?|no ha terminado/); assert.match(frase("SALIDA 1"), /FALLO/);
});
test("resumen de GitHub: aprobada, fallida, omitida, cancelada y sin ejecutar son cinco cosas distintas, y solo la primera sale bien", () => {
  const d = mkdtempSync(tmpdir() + "/resumen-"), f = d + "/salida.txt", guion = fileURLToPath(new URL("../.github/resumen.mjs", import.meta.url));
  const correr = (txt, trabajo, ...modo) => {
    for (const x of ["salida.txt", "resumen", "sale"]) rmSync(d + "/" + x, { force: true }); if (txt !== null) writeFileSync(f, txt);
    const r = spawnSync(process.execPath, [guion, "Prueba", f, trabajo, ...modo], { encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: d + "/resumen", GITHUB_OUTPUT: d + "/sale" } });
    return [r.status, readFileSync(d + "/resumen", "utf8"), existsSync(d + "/sale") ? readFileSync(d + "/sale", "utf8").trim() : "", r.stdout];
  };
  try {
    for (const [txt, trabajo, dice, sale] of [
      [sal(4, 0, 0), "success", /✅ Aprobada[^]*\| 4 \| 0 \| 0 \| 0 \|/, "resultado=aprobada"], [sal(3, 1, 0) + "✖ la que falla (3ms)\n", "failure", /❌ Con fallos[^]*\| 3 \| 1 \| 0 \| 0 \|[^]*la que falla/, "resultado=fallo"],
      [sal(3, 0, 1) + "﹣ la omitida # motivo\n", "success", /NO COMPROBADA[^]*\| 3 \| 0 \| 1 \| 0 \|[^]*la omitida/, "resultado=no-comprobada"], [sal(3, 1, 1), "failure", /❌ Con fallos/, "resultado=fallo"],
      [sal(3, 0, 0, 2), "failure", /🚫 Cancelada[^]*\| 3 \| 0 \| 0 \| 2 \|/, "resultado=cancelada"], [sal(4, 0, 0), "cancelled", /🚫 Cancelada/, "resultado=cancelada"], ["✔ una (1ms)\n", "cancelled", /🚫 Cancelada/, "resultado=cancelada"],
      [sal(4, 0, 0), "failure", /❌ Con fallos/, "resultado=fallo"], [null, "failure", /⛔ No ejecutada/, "resultado=no-ejecutada"], ["✔ una (1ms)\n", "failure", /⛔ No ejecutada/, "resultado=no-ejecutada"], [sal(0, 0, 0), "success", /⛔ No ejecutada/, "resultado=no-ejecutada"]]) {
      const [st, md] = correr(txt, trabajo), [ste, mde, s, log] = correr(txt, trabajo, "--externo"); assert.match(md, dice); assert.equal(mde, md); assert.equal(s, sale);
      assert.equal(st, sale === "resultado=aprobada" ? 0 : 1, md); assert.equal(ste, /=(aprobada|no-comprobada)$/.test(sale) ? 0 : 1, md); if (sale === "resultado=no-comprobada") assert.match(log, /^::warning .*NO COMPROBADA/m);
    }
    assert.equal(correr("found 0 vulnerabilities\n", "success", "--orden")[0], 0); assert.equal(correr("1 high\n", "failure", "--orden")[0], 1); assert.equal(correr(null, "failure", "--orden")[0], 1); assert.equal(correr(null, "success", "--orden")[0], 1);
    for (const [txt, trabajo, st, dice] of [["found 0 vulnerabilities\n", "success", 0, /\*\*0\*\*/], ["3 vulnerabilities (1 moderate, 2 high)\n", "failure", 1, /Con fallos[^]*\*\*3\*\*/], ["3 vulnerabilities (1 moderate, 2 high)\n", "success", 1, /\*\*3\*\*/], ["npm error audit endpoint returned an error\n", "failure", 1, /No ha dicho/], ["nada\n", "success", 1, /No ha dicho/]]) { const r = correr(txt, trabajo, "--vulnerabilidades"); assert.equal(r[0], st, txt); assert.match(r[1], dice); }
    const mal = spawnSync(process.execPath, [guion, "Prueba", f, ""], { encoding: "utf8" }); assert.equal(mal.status, 2, "mal llamado no aprueba nada");
  } finally { rmSync(d, { recursive: true, force: true }); }
  assert.equal(estado(contar("ℹ pass 1\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 1\n"), true), "no-comprobada", "una prueba sin escribir no está aprobada");
});
test("npm audit: el informe dice la cifra que da, y sin cifra es un fallo", () => {
  for (const [t, n] of [["found 0 vulnerabilities", 0], ["1 high severity vulnerability", 1], ["2 moderate severity vulnerabilities", 2], ["12 vulnerabilities (3 low, 9 high)", 12], ["npm error 503", null]]) assert.equal(vulnerabilidades("x\n" + t + "\n"), n, t);
  assert.equal(frase("found 0 vulnerabilities\nSALIDA 0\n", "npm audit"), "**0 vulnerabilidades**"); assert.match(frase("1 high severity vulnerability\nSALIDA 1\n", "npm audit"), /^\*\*FALLO: 1/); assert.match(frase("npm error 503\nSALIDA 1\n", "npm audit"), /FALLO.*no ha dicho/); assert.match(frase("nada\nSALIDA 0\n", "npm audit"), /FALLO/);
});
test("informe: una salida de otro código, a medias, de otra orden o con otra configuración no cuenta", () => {
  const h = "a".repeat(64), f = ORDENES.find((x) => x[0] === "pg17"), t = (a, b, o = "npm run test:postgres", v = "17.10") => `HUELLA ${a}\nORDEN ${o}\nENTORNO\nBase de datos: PostgreSQL ${v}\n${sal(1, 0, 0)}${b ? `HUELLA ${b}\n` : ""}`;
  assert.equal(noVale(t(h, h), h, f), null); assert.equal(noVale(t(h, h, "npm run test:postgres -- --x=2"), h, f), null); assert.match(noVale(t("b".repeat(64), "b".repeat(64)), h, f), /no es de este código/); assert.match(noVale(t(h, "b".repeat(64)), h, f), /a mitad/); assert.match(noVale(t(h, ""), h, f), /no ha terminado/); assert.match(noVale(sal(1, 0, 0), h, f), /no es de este código/);
  assert.match(noVale(t(h, h, "npm test"), h, f), /es la salida de/); assert.match(noVale(t(h, h, "npm run test:postgresql"), h, f), /es la salida de/); assert.match(noVale(t(h, h, undefined, "15.17"), h, f), /otra configuración/);
});
test("huella: cambia con cualquier archivo menos con el propio informe", () => {
  const h = (...l) => huella(() => l.join("\n")), a = "100644 blob 1\tsw.js", i = (n) => `100644 blob ${n}\tpruebas/RESULTADOS.md`;
  assert.equal(h(a, i(1)), h(a, i(2))); assert.notEqual(h(a, i(1)), h("100644 blob 2\tsw.js", i(1))); assert.notEqual(h(a), h(a, "100644 blob 1\totro.js")); assert.throws(() => h(""));
});
test("el resumen entiende la salida de verdad de node --test", () => {
  const d = mkdtempSync(tmpdir() + "/salida-"), env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const de = (codigo) => { writeFileSync(d + "/x.test.mjs", 'import { test } from "node:test";\n' + codigo); const r = spawnSync(process.execPath, ["--test", "--test-reporter=spec", d + "/x.test.mjs"], { encoding: "utf8", env, timeout: 30000 }); return estado(contar(r.stdout), r.status === 0); };
  try {
    assert.equal(de('test("a", () => {});'), "aprobada"); assert.equal(de('test("a", () => {}); test("b", () => { throw 1; });'), "fallo"); assert.equal(de('test("a", () => {}); test("b", (t) => t.skip("x"));'), "no-comprobada");
    assert.equal(de('test("a", { timeout: 50 }, () => new Promise((ok) => setTimeout(ok, 3000)));'), "cancelada", "Node la cuenta en cancelled, con fail 0"); assert.equal(de("throw 1;"), "fallo");
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("flujos: los servicios de otros no se lanzan en los PR, y ningún fallo se esconde", () => {
  const dir = new URL("../.github/workflows/", import.meta.url), y = Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(new URL(f, dir), "utf8")]));
  const guiones = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).scripts, externas = Object.keys(guiones).filter((k) => /con-internet/.test(guiones[k]));
  for (const [f, t] of Object.entries(y)) {
    assert.doesNotMatch(t, /continue-on-error|\|\| *(true|:|exit 0)|set \+e/, f); const trabajos = t.slice(t.indexOf("\njobs:")).split(/^ {2}(?=[\w-]+:\n)/m).slice(1); assert.ok(trabajos.length, f);
    for (const x of trabajos) { if (/^ {4}uses: \.\/\.github\/workflows\/servicio\.yml$/m.test(x)) continue; assert.match(x, /timeout-minutes/, f + ": " + x.slice(0, 30)); if (/tee salida\.txt/.test(x)) assert.match(x, /if: always\(\)\n +run: node \.github\/resumen\.mjs .* \$\{\{ job\.status \}\}/, f); }
    assert.match(t, /^defaults:\n {2}run:\n {4}shell: bash/m, f + ": sin pipefail, tee taparía los fallos");
    if (/^ {2}pull_request:/m.test(t)) for (const k of externas) assert.ok(!new RegExp(`${k}(?![\\w-])`).test(t), `${f} lanza ${k} en los PR`); else assert.doesNotMatch(t.slice(t.indexOf("\non:"), t.indexOf("\njobs:")), /^ {2}(pull_request|push)/m, f);
  }
  const ext = y["servicios-externos.yml"]; assert.match(ext, /^ {2}workflow_dispatch:/m); assert.match(ext, /^ {2}schedule:/m);
  // cada servicio, en su propia llamada: sin matriz ni salidas compartidas, el orden en que terminen da igual
  const uno = y["servicio.yml"]; assert.doesNotMatch(ext + uno, /matrix|strategy:/); assert.doesNotMatch(ext, /outputs|needs:/);
  const llamadas = [...ext.matchAll(/^ {2}(\w+):\n {4}name: .+\n {4}uses: \.\/\.github\/workflows\/servicio\.yml\n {4}with: \{ nombre: [^,]+, orden: "(test:\w+)" \}$/gm)].map((m) => m[2]);
  assert.deepEqual(llamadas, ["test:ministerio", "test:photon", "test:osrm", "test:importacion", "test:push", "test:publicada"]); for (const k of llamadas) assert.match(guiones[k], /^node --test pruebas\/con-internet\/[\w-]+\.test\.mjs$/, k + ": un solo servicio");
  assert.match(uno, /^on:\n {2}workflow_call:\n/m); assert.equal(uno.match(/^ {6}resultado: /gm).length, 1); assert.ok(uno.includes("resultado: ${{ steps.resumen.outputs.resultado }}"));
  assert.ok(uno.includes("if: ${{ !cancelled() && needs.ejecutar.result == 'success' && needs.ejecutar.outputs.resultado == 'aprobada' }}"), "solo se certifica si está aprobada"); assert.match(uno, /resumen\.mjs .* --externo\n/);
  assert.doesNotMatch(y["pruebas.yml"] + y["supabase-real.yml"], /--externo/, "en las obligatorias, omitida es un fallo");
});
test("RESULTADOS.md: una fila que falta o que no dice lo mismo que su detalle se detecta", () => {
  const md = (dice) => "\n" + ORDENES.map(([, o]) => `| \`${o}\` | ${o === "npm audit" ? dice : "**NO EJECUTADA**"} | x |`).join("\n") + "\n\n### npm audit\n\n```\nfound 0 vulnerabilities\nSALIDA 0\n```\n";
  assert.deepEqual(incoherencias(md("**0 vulnerabilidades**")), []); assert.deepEqual(incoherencias(md("**Correcto**")), ["npm audit"]); assert.deepEqual(incoherencias(md("**0 vulnerabilidades**").replace("| `npm test` ", "| `otra` ")), ["npm test"]); assert.deepEqual(incoherencias(md("**0 vulnerabilidades**").replace("`npm test` | **NO EJECUTADA**", "`npm test` | **200 aprobadas, 0 fallos, 0 omitidas**")), ["npm test"]);
});
test("avisos: distingue entre Google, la red y el navegador", () => {
  const g = "Registration response error message: PHONE_REGISTRATION_ERROR\nDelaying GCM registration of app: x for 20500 milliseconds";
  assert.match(culpable({ como: "error" }, g), /^fallo de Google.*PHONE_REGISTRATION_ERROR.*21 s/); assert.match(culpable({ como: "ok" }, g), /después lo ha aceptado/); assert.equal(culpable({ como: "ok" }, ""), "sin incidencias");
  assert.match(culpable({ como: "error" }, "net::ERR_NAME_NOT_RESOLVED"), /no se llega.*NAME_NOT_RESOLVED/); assert.match(culpable({ como: "error", dato: "NotAllowedError: x" }, g.split("\n")[1]), /^fallo del navegador: NotAllowedError/); assert.match(culpable({ como: "nada" }, ""), /navegador: no contesta/);
});
test("avisos: un envío rechazado por culpa de LitroGo es un fallo, no una prueba omitida", () => {
  const de = (x) => rechazo("push: incierto antes\n" + x + "\notra cosa\n").deFuera;
  for (const x of ["push: rechazado 429", "push: rechazado 500", "push: rechazado 503", "push: caducado 404", "push: caducado 410", "push: incierto sin respuesta en 10000 ms", "push: rechazado ENOTFOUND", "push: rechazado ECONNREFUSED"]) assert.equal(de(x), true, x);
  for (const x of ["push: rechazado 400", "push: rechazado 401", "push: rechazado 403", "push: rechazado 413", "push: suscripción no válida: x", "push: rechazado "]) assert.equal(de(x), false, x);
  assert.equal(rechazo("").deFuera, false, "sin intentarlo tampoco");
});
test("service worker: una bajada nueva vuelve a sonar; el mismo aviso repetido, no; y solo se abren páginas de LitroGo", async () => {
  const ev = {}, vistos = []; const espera = (e) => new Promise((ok) => ev[e.tipo]({ ...e, waitUntil: (p) => Promise.resolve(p).then(ok) }));
  let abierta; const self = { addEventListener: (t, f) => (ev[t] = f), registration: { scope: "https://x.es/LitroGo/", getNotifications: async ({ tag }) => vistos.filter((n) => n.tag === tag).slice(-1), showNotification: async (t, o) => { vistos.push(o); } }, clients: { matchAll: async () => [], openWindow: async (u) => (abierta = u) } };
  vm.runInNewContext(readFileSync(new URL("../sw.js", import.meta.url), "utf8"), { self, URL, caches: {}, location: { origin: "https://x.es" }, console });
  const push = (d) => espera({ tipo: "push", data: { json: () => d } }), a = { titulo: "Bajada", etiqueta: "alerta-1", url: "alertas.html" };
  await push({ ...a, texto: "1,40" }); await push({ ...a, texto: "1,40" }); await push({ ...a, texto: "1,35" }); await push({ ...a, etiqueta: "alerta-2", texto: "1,35" }); assert.deepEqual(vistos.map((n) => n.renotify), [true, false, true, true]);
  await espera({ tipo: "push", data: { json: () => { throw new Error("no es JSON"); } } }); assert.equal(vistos.length, 5, "un aviso ilegible también enseña algo: Chrome lo exige"); assert.equal(vistos[4].tag, undefined);
  await espera({ tipo: "push", data: { json: () => null } }); assert.equal(vistos.length, 6, "null también es JSON");
  for (const [url, va] of [["repostajes.html", "https://x.es/LitroGo/repostajes.html"], ["https://malo.es/", "https://x.es/LitroGo/alertas.html"], ["javascript:alert(1)", "https://x.es/LitroGo/alertas.html"], ["https://[", "https://x.es/LitroGo/alertas.html"], [undefined, "https://x.es/LitroGo/alertas.html"]]) { await espera({ tipo: "notificationclick", notification: { close() {}, data: { url } } }); assert.equal(abierta, va); }
});
