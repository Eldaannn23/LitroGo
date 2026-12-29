// Que ningún informe pueda dar por aprobado lo que no lo está, y que la prueba de avisos culpe a quien toca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { contar, estado, frase, ORDENES } from "./informe.mjs";
import { culpable } from "./ayuda/registro-push.mjs";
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
      [sal(4, 0, 0), "success", /✅ Aprobada[^]*\| 4 \| 0 \| 0 \| 0 \|/, "x=aprobada"], [sal(3, 1, 0) + "✖ la que falla (3ms)\n", "failure", /❌ Con fallos[^]*\| 3 \| 1 \| 0 \| 0 \|[^]*la que falla/, "x=fallo"],
      [sal(3, 0, 1) + "﹣ la omitida # motivo\n", "success", /NO COMPROBADA[^]*\| 3 \| 0 \| 1 \| 0 \|[^]*la omitida/, "x=no-comprobada"], [sal(3, 1, 1), "failure", /❌ Con fallos/, "x=fallo"],
      [sal(3, 0, 0, 2), "failure", /🚫 Cancelada[^]*\| 3 \| 0 \| 0 \| 2 \|/, "x=cancelada"], [sal(4, 0, 0), "cancelled", /🚫 Cancelada/, "x=cancelada"], ["✔ una (1ms)\n", "cancelled", /🚫 Cancelada/, "x=cancelada"],
      [sal(4, 0, 0), "failure", /❌ Con fallos/, "x=fallo"], [null, "failure", /⛔ No ejecutada/, "x=no-ejecutada"], ["✔ una (1ms)\n", "failure", /⛔ No ejecutada/, "x=no-ejecutada"], [sal(0, 0, 0), "success", /⛔ No ejecutada/, "x=no-ejecutada"]]) {
      const [st, md] = correr(txt, trabajo), [ste, mde, s, log] = correr(txt, trabajo, "--externo", "x"); assert.match(md, dice); assert.equal(mde, md); assert.equal(s, sale);
      assert.equal(st, sale === "x=aprobada" ? 0 : 1, md); assert.equal(ste, /aprobada|no-comprobada/.test(sale) ? 0 : 1, md); if (sale === "x=no-comprobada") assert.match(log, /^::warning .*NO COMPROBADA/m);
    }
    assert.equal(correr("found 0 vulnerabilities\n", "success", "--orden")[0], 0); assert.equal(correr("1 high\n", "failure", "--orden")[0], 1); assert.equal(correr(null, "failure", "--orden")[0], 1); assert.equal(correr(null, "success", "--orden")[0], 1);
    const mal = spawnSync(process.execPath, [guion, "Prueba", f, ""], { encoding: "utf8" }); assert.equal(mal.status, 2, "mal llamado no aprueba nada");
  } finally { rmSync(d, { recursive: true, force: true }); }
  assert.equal(estado(contar("ℹ pass 1\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 1\n"), true), "no-comprobada", "una prueba sin escribir no está aprobada");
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
    for (const x of trabajos) { assert.match(x, /timeout-minutes/, f + ": " + x.slice(0, 30)); if (/tee salida\.txt/.test(x)) assert.match(x, /if: always\(\)\n +run: node \.github\/resumen\.mjs .* \$\{\{ job\.status \}\}/, f); }
    assert.match(t, /^defaults:\n {2}run:\n {4}shell: bash/m, f + ": sin pipefail, tee taparía los fallos");
    if (/^ {2}pull_request:/m.test(t)) for (const k of externas) assert.ok(!new RegExp(`${k}(?![\\w-])`).test(t), `${f} lanza ${k} en los PR`); else assert.doesNotMatch(t.slice(t.indexOf("\non:"), t.indexOf("\njobs:")), /^ {2}(pull_request|push)/m, f);
  }
  const ext = y["servicios-externos.yml"]; assert.match(ext, /^ {2}workflow_dispatch:/m); assert.match(ext, /^ {2}schedule:/m);
  const claves = [...ext.matchAll(/clave: (\w+)/g)].map((m) => m[1]); assert.equal(claves.length, 5);
  for (const k of claves) { assert.ok(ext.includes(`${k}: \${{ steps.resumen.outputs.${k} }}`), k); assert.ok(ext.includes(`needs.ejecutar.outputs.${k} == 'aprobada'`), k + " solo se certifica si está aprobada"); }
  assert.doesNotMatch(y["pruebas.yml"] + y["supabase-real.yml"], /--externo/, "en las obligatorias, omitida es un fallo");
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
  await espera({ tipo: "push", data: { json: () => null } }); assert.equal(vistos.length, 6, "null también es JSON");
  for (const [url, va] of [["repostajes.html", "https://x.es/LitroGo/repostajes.html"], ["https://malo.es/", "https://x.es/LitroGo/alertas.html"], ["javascript:alert(1)", "https://x.es/LitroGo/alertas.html"]]) { await espera({ tipo: "notificationclick", notification: { close() {}, data: { url } } }); assert.equal(abierta, va); }
});
