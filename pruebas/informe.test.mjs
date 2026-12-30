// Que ningún informe pueda dar por aprobado lo que no lo está, y que la prueba de avisos culpe a quien toca.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { contar, cuerpo, deGitHub, detalle, entornoLimpio, esperadas, estado, frase as escrita, GITHUB, huella, incoherencias, leerInforme, LOCALES, nota, noVale, resultado, VARIABLES, vulnerabilidades } from "./informe.mjs";
import { culpable, rechazo } from "./ayuda/registro-push.mjs";
const guiones = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).scripts, frase = (t, o) => escrita(resultado(t, o)), H = "a".repeat(64), C = "c".repeat(40);
const informe = fileURLToPath(new URL("./informe.mjs", import.meta.url)), sinNode = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^NODE_/.test(k)));
const sal = (p, f, s, c = 0, x = 0) => `ℹ pass ${p}\nℹ fail ${f}\nℹ cancelled ${c}\nℹ skipped ${s}\nSALIDA ${x}\n`;

test("informe: solo es aprobado lo que ha terminado, sin fallos y sin omitidas", () => {
  assert.equal(frase(sal(4, 0, 0)), "**Aprobada**: 4 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas"); assert.equal(frase("SALIDA 0\n", "npm run test:tipos"), "**Aprobada**: termina bien"); assert.match(frase("SALIDA 0\n", "npm test"), /FALLIDA/, "unas pruebas sin totales no han terminado bien");
  assert.match(frase(sal(0, 0, 1)), /^\*\*NO COMPROBADA/); assert.match(frase(sal(3, 0, 1)), /^\*\*NO COMPROBADA/); assert.match(frase("NO EJECUTADA: faltan claves\n" + sal(0, 0, 8)), /^\*\*NO EJECUTADA/); assert.match(frase(sal(3, 1, 0, 0, 1)), /^\*\*FALLIDA\*\*: 3 aprobadas, 1 fallidas/); assert.match(frase(sal(3, 0, 0, 2, 1)), /^\*\*CANCELADA.* 2 canceladas/); assert.match(frase(sal(3, 1, 0, 2, 1)), /^\*\*FALLIDA.*1 fallidas.*2 canceladas/); assert.match(frase("ℹ pass 3\nSALIDA 0"), /FALLIDA/, "sin todos los totales no se sabe");
  assert.match(frase(sal(4, 0, 0, 0, 1)), /FALLIDA.*código 1/); for (const x of ["", undefined]) assert.equal(frase(x), "**NO EJECUTADA**"); assert.match(frase(sal(0, 0, 0)), /^\*\*NO EJECUTADA/); assert.match(frase("a medias"), /FALLIDA.*no ha terminado/); assert.match(frase("SALIDA 1"), /FALLIDA/);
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
  assert.equal(frase("found 0 vulnerabilities\nSALIDA 0\n", "npm audit"), "**Aprobada**: 0 vulnerabilidades"); assert.match(frase("1 high severity vulnerability\nSALIDA 1\n", "npm audit"), /^\*\*FALLIDA\*\*: 1/); assert.match(frase("npm error 503\nSALIDA 1\n", "npm audit"), /FALLIDA.*no ha dicho/); assert.match(frase("nada\nSALIDA 0\n", "npm audit"), /FALLIDA/); assert.match(frase("found 0 vulnerabilities\nSALIDA 1\n", "npm audit"), /FALLIDA/);
});
/** La salida completa y correcta de una de las órdenes, para estropearla de una en una. */
function completa(clave, { entorno, extra = "", nombres } = {}) {
  const p = LOCALES.find((x) => x.clave === clave), g = guiones[p.orden === "npm test" ? "test" : p.orden.split(" ")[2]], l = nombres || esperadas(p.orden);
  const vars = entorno ?? Object.entries(p.entorno || {}).map(([k, v]) => ` ${k}=${v instanceof RegExp ? "http://localhost:8080/" : v}`).join("");
  return `HUELLA ${H}\nCOMMIT ${C}\nORDEN ${p.orden}\nENTORNO${vars}\nSISTEMA Windows, Node 26\nFECHA 2026-12-30T10:00:00.000Z\n${g ? `\n> ${p.orden === "npm test" ? "test" : p.orden.split(" ")[2]}\n> ${g}\n\n` : ""}${p.dice ? `Base de datos: PostgreSQL ${p.nota.slice(-2)}.4\n` : ""}${extra}${l.map((x) => `✔ ${x} (1.5ms)\n`).join("")}ℹ tests ${l.length}\n${sal(l.length, 0, 0).replace("SALIDA", "\nSALIDA")}HUELLA ${H}\n`;
}
const vale = (t, clave) => noVale(t, H, C, LOCALES.find((x) => x.clave === clave));
test("informe: la salida completa de cada orden vale, y con cualquier cambio en la orden deja de valer", () => {
  for (const p of LOCALES) assert.equal(vale(completa(p.clave), p.clave), null, p.clave);
  for (const o of ["npm run test:postgres -- --test-name-pattern=permisos", "npm run test:postgres -- --test-skip-pattern=x", "npm run test:postgres -- --x=2", "npm run test:postgres --", "npm run test:postgres ", " npm run test:postgres", "npm run test:postgresql", "npm run test:postgre", "npm run", "", "npm test", "npm run test:postgres && true", "npm run test:postgres; exit 0"])
    assert.match(vale(completa("pg17").replace("ORDEN npm run test:postgres\n", `ORDEN ${o}\n`), "pg17"), /es la salida de/, o);
  // la cabecera dice la orden buena, pero npm escribe lo que ha lanzado de verdad
  const g = guiones["test:postgres"];
  for (const l of [g + " --test-name-pattern=permisos", g + " --test-only", g + " --test-shard=1/2", g.replace(" pruebas/turnos.test.mjs", ""), g.replace("node --test", "node --test --test-skip-pattern=x"), g + "\n> " + g]) assert.match(vale(completa("pg17").replace("> " + g + "\n", `> ${l}\n`), "pg17"), /no es exactamente su orden/, l);
  assert.match(vale(completa("pg17").replace("> " + g + "\n", ""), "pg17"), /no es exactamente su orden/);
});
test("informe: una ejecución parcial, a medias, repetida, de otro código o con otro entorno no cuenta", () => {
  const t = completa("pg17"), una = esperadas("npm run test:postgres")[3], mal = (x, m, que) => assert.match(vale(x, "pg17") || "VALE", m, que);
  mal(t.replace(`✔ ${una} (1.5ms)\n`, ""), /ejecución parcial: faltan 1/, "falta una sola prueba"); mal(completa("pg17", { nombres: [una] }), /ejecución parcial/, "solo una"); assert.equal(vale(t.replace(`✔ ${una} (1.5ms)`, `﹣ ${una} (1.5ms) # motivo`), "pg17"), null, "omitida sí ha salido: cuenta como NO COMPROBADA");
  mal(t.replace(/\nSALIDA 0\n[^]*$/, "\n"), /no es una salida completa/, "cortada"); mal(t.slice(0, -10), /no es de este código|completa/); mal(t + t, /./, "dos seguidas"); mal(t + "algo más\n", /no es una salida completa/); mal(sal(1, 0, 0), /no es una salida completa/); mal("", /no es una salida completa/);
  mal(t.replace(/ℹ tests \d+\n/, "$&$&"), /más de una ejecución/); mal(t.replace("✔", "SALIDA 0\n✔"), /más de una ejecución/);
  mal(t.replaceAll(H, "b".repeat(64)), /no es de este código/); mal(t.replace(new RegExp(`HUELLA ${H}\\n$`), `HUELLA ${"b".repeat(64)}\n`), /a mitad/); mal(t.replace(`COMMIT ${C}`, `COMMIT ${"d".repeat(40)}`), /del commit d/);
  mal(t.replace("PostgreSQL 17.4", "PostgreSQL 15.4"), /otra configuración/); mal(t.replace("Base de datos: PostgreSQL 17.4\n", ""), /otra configuración/, "ha caído en PGlite");
  for (const v of ["NODE_OPTIONS=--test-name-pattern=x", "RELOJ=2026-01-01T00:00:00Z", "PUSH_FALSO=1"]) mal(completa("pg17", { entorno: " PG_PRUEBAS=(puesta) " + v }), /se ha ejecutado con/, v); mal(t.replace("PG_PRUEBAS=(puesta)", "PG_PRUEBAS=postgres://a:b@c/d"), /se ha ejecutado con/, "ni con la contraseña a la vista");
  assert.match(vale(completa("oct", { entorno: "" }), "oct"), /sin RELOJ/); assert.match(vale(completa("oct", { entorno: " RELOJ=2026-10-26T00:30:00Z" }), "oct"), /se ha ejecutado con RELOJ/); assert.match(vale(completa("rama", { entorno: "" }), "rama"), /sin PUBLICADA/, "la web publicada no es esta rama"); assert.match(vale(completa("rama", { entorno: " PUBLICADA=https://eldaannn23.github.io/LitroGo/" }), "rama"), /con PUBLICADA/); assert.match(vale(completa("pub", { entorno: " PUBLICADA=http://localhost:1/" }), "pub"), /con PUBLICADA/);
});
test("informe: filtrar pruebas de verdad, con argumentos o con el entorno, no da nunca una ejecución completa", () => {
  // se ejecuta de verdad: así lo haría quien quisiera colar una parte como el todo
  const d = mkdtempSync(tmpdir() + "/filtro-"), nombres = ["la primera", "la segunda", "la tercera"], p = { orden: "npm run test:enlaces" }, g = guiones["test:enlaces"];
  const lanzar = (args, env = {}) => { const r = spawnSync(process.execPath, ["--test", "--test-reporter=spec", ...args, d + "/x.test.mjs"], { encoding: "utf8", env: { ...sinNode(), ...env }, timeout: 60000 }); return `HUELLA ${H}\nCOMMIT ${C}\nORDEN ${p.orden}\nENTORNO\nSISTEMA x\nFECHA x\n> test:enlaces\n> ${g}\n${r.stdout.replaceAll("\r\n", "\n")}\nSALIDA ${r.status}\nHUELLA ${H}\n`; };
  try {
    writeFileSync(d + "/x.test.mjs", 'import { test } from "node:test";\n' + nombres.map((x) => `test("${x}", () => {});`).join("\n"));
    assert.equal(noVale(lanzar([]), H, C, p, nombres), null, "entera, vale");
    for (const [args, env] of [[["--test-name-pattern=primera"]], [["--test-skip-pattern=segunda"]], [["--test-only"]], [[], { NODE_OPTIONS: "--test-name-pattern=primera" }]]) { const t = lanzar(args, env); if (args[0] === "--test-only" && nombres.every((x) => t.includes(x))) continue; assert.match(t, /\nSALIDA 0\n/); assert.match(noVale(t, H, C, p, nombres) || "VALE", /ejecución parcial/, args + JSON.stringify(env)); }
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("informe: con el npm de verdad, la orden exacta vale; con argumentos o con el entorno filtrado, no", () => {
  const p = LOCALES.find((x) => x.clave === "enl"), raiz = fileURLToPath(new URL("..", import.meta.url));
  const lanzar = (args, env = {}) => { const r = spawnSync(["npm run test:enlaces", ...args].join(" "), { shell: true, cwd: raiz, encoding: "utf8", env: { ...entornoLimpio(p).env, ...env }, timeout: 60000 }); assert.equal(r.status, 0, r.stdout + r.stderr); return `HUELLA ${H}\nCOMMIT ${C}\nORDEN ${p.orden}\nENTORNO\nSISTEMA x\nFECHA x\n${r.stdout.replaceAll("\r\n", "\n")}\nSALIDA ${r.status}\nHUELLA ${H}\n`; };
  assert.equal(noVale(lanzar([]), H, C, p), null); assert.match(noVale(lanzar(["--", "--test-name-pattern=CSP"]), H, C, p), /no es exactamente su orden/); assert.match(noVale(lanzar([], { NODE_OPTIONS: "--test-name-pattern=enlaces" }), H, C, p), /ejecución parcial/);
});
test("informe: \"ejecutar\" solo admite una clave conocida, sin argumentos, y limpia el entorno", () => {
  for (const a of [["ejecutar", "x"], ["ejecutar", "x", "enl", "--test-name-pattern=x"], ["ejecutar", "x", "enl", "--", "--test-only"], ["ejecutar", "x", "npm run test:enlaces"], ["ejecutar", "x", "enl", "seg"], ["ejecutar", "x", "nada"], ["escribir"], ["escribir", "x", "--fuerza"], ["github", "x", "1;2"], []]) { const r = spawnSync(process.execPath, [informe, ...a], { encoding: "utf8", env: sinNode() }); assert.equal(r.status, 2, a.join(" ") + r.stdout); }
  const sucio = { PATH: "p", HOME: "h", NODE_OPTIONS: "--test-name-pattern=x", NODE_TEST_CONTEXT: "1", npm_config_node_options: "--test-only", NPM_CONFIG_AUDIT_LEVEL: "critical", npm_config_ignore_scripts: "true", FORCE_COLOR: "1", ...Object.fromEntries(VARIABLES.map((k) => [k, "http://localhost:1/"])) };
  for (const p of LOCALES) { const { env, puesto } = entornoLimpio(p, sucio); assert.deepEqual(Object.keys(env).filter((k) => !/^npm_config_(user|global)config$/.test(k)).sort(), ["HOME", "PATH", ...Object.keys(p.entorno || {})].sort(), p.clave); for (const [k, v] of Object.entries(puesto)) if (/^(PG|SUPABASE)/.test(k)) assert.equal(v, "(puesta)", "el valor no se escribe"); assert.ok(!existsSync(env.npm_config_userconfig)); }
  assert.equal(entornoLimpio(LOCALES.find((x) => x.clave === "oct"), sucio).env.RELOJ, "2026-10-25T00:30:00Z", "el reloj lo pone el informe, no quien lo lanza");
  // ninguna variable que lean las pruebas o la función se queda fuera de la lista
  const leidas = new Set(); for (const [dir, re] of [["pruebas/", /\.mjs$/], ["pruebas/ayuda/", /\.mjs$/], ["pruebas/con-internet/", /\.mjs$/], ["pruebas/extensiones/", /\.mjs$/], ["pruebas/postgres/", /\.mjs$/], ["supabase/functions/importar-precios/", /\.ts$/]]) for (const f of readdirSync(new URL("../" + dir, import.meta.url)).filter((x) => re.test(x))) for (const m of readFileSync(new URL(`../${dir}${f}`, import.meta.url), "utf8").matchAll(/process\.env\.(\w+)|Deno\.env\.get\("(\w+)"\)|\bnum\("([A-Z_]+)"/g)) leidas.add(m[1] || m[2] || m[3]);
  assert.ok(leidas.has("RELOJ") && leidas.has("PG_PRUEBAS")); assert.deepEqual([...leidas].filter((k) => !VARIABLES.includes(k) && !/^(NODE_TEST_CONTEXT|GITHUB_\w+)$/.test(k)), []);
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
    const cuando = t.slice(t.indexOf("\non:"), t.indexOf("\njobs:")); if (/^ {2}pull_request:/m.test(t)) for (const k of externas) assert.ok(!new RegExp(`${k}(?![\\w-])`).test(t), `${f} lanza ${k} en los PR`); else { assert.doesNotMatch(cuando, /^ {2}pull_request/m, f); if (/^ {2}push:/m.test(cuando)) assert.match(cuando, /^ {2}push:\n {4}branches: \["comprobar\/\*\*"\]\n/m, f + ": solo en las ramas de comprobar"); }
    // las órdenes, sin argumentos: también aquí se podrían saltar pruebas
    for (const [, o] of t.matchAll(/^ +(?:- )?run: (npm (?!ci$).*)$/gm)) assert.match(o, /^npm (test|audit|run [\w:]+|run "\$ORDEN") 2>&1 \| tee salida\.txt( #.*)?$/, f + ": " + o); assert.doesNotMatch(t, /NODE_OPTIONS|npm_config/i, f);
    // un valor sin comillas con ": " dentro no es YAML válido: GitHub no puede leer el archivo y no se ejecuta nada
    for (const l of t.split("\n")) { const v = /^ *(?:- )?[\w-]+: +([^"'|>{[&*!#\s].*)$/.exec(l)?.[1]; if (v) assert.doesNotMatch(v.replace(/ #.*$/, ""), /: /, `${f}: ${l.trim()}`); }
    // permisos: solo leer; nada de cambiarlos en un trabajo
    assert.deepEqual([...t.matchAll(/^ *permissions:.*\n((?: +.*\n)*?)(?=\S|\n)/gm)].map((m) => m[1].trim()), ["contents: read"], f);
    for (const [, img] of t.matchAll(/^ +image: (.+)$/gm)) assert.match(img, /@(sha256:|\$\{\{ matrix\.firma \}\})/, f + ": imagen sin fijar");
  }
  // las claves, solo en los pasos que las usan: "npm ci" ejecuta programas de otros. Y nunca en una orden: saldrían en el registro
  for (const [f, t] of Object.entries(y)) { if (f !== "supabase-real.yml") { assert.doesNotMatch(t, /secrets\./, f); continue; }
    const pasos = t.slice(t.indexOf("\n    steps:")).split(/^ {6}- /m); assert.doesNotMatch(pasos[0] + t.slice(0, t.indexOf("\n    steps:")), /secrets\./, "claves para todo el trabajo"); const con = pasos.filter((x) => x.includes("secrets.")); assert.equal(con.length, 2); for (const x of con) { assert.doesNotMatch(x, /npm ci|uses:/); assert.doesNotMatch(x.replace(/^ {10}\w+: \$\{\{ secrets\.\w+ \}\}$/gm, ""), /secrets\./); } }
  // lo que el informe espera de GitHub existe con ese nombre y esa orden
  for (const p of GITHUB) { const t = y[p.flujo], n = p.servicio || p.trabajo, v = p.nota?.split(" ").at(-1), nombre = v ? n.replace(v, "${{ matrix.version }}") : n; assert.ok(t.includes(`name: ${nombre}\n`), n); if (v) assert.match(t, new RegExp(`version: ${v.replaceAll(".", "\\.")},`)); if (!p.servicio) assert.match(t.split(`name: ${nombre}\n`)[1].split(/^ {2}\w+:\n/m)[0], new RegExp(`run: ${p.orden} 2>&1`), n); }
  const ext = y["servicios-externos.yml"]; assert.match(ext, /^ {2}workflow_dispatch:/m); assert.match(ext, /^ {2}schedule:/m);
  // cada servicio, en su propia llamada: sin matriz ni salidas compartidas, el orden en que terminen da igual
  const uno = y["servicio.yml"]; assert.doesNotMatch(ext + uno, /matrix|strategy:/); assert.doesNotMatch(ext, /outputs|needs:/);
  const llamadas = [...ext.matchAll(/^ {2}(\w+):\n {4}name: .+\n {4}uses: \.\/\.github\/workflows\/servicio\.yml\n {4}with: \{ nombre: [^,]+, orden: "(test:\w+)" \}$/gm)].map((m) => m[2]);
  assert.deepEqual(llamadas, ["test:ministerio", "test:photon", "test:osrm", "test:importacion", "test:push", "test:publicada"]); for (const k of llamadas) assert.match(guiones[k], /^node --test pruebas\/con-internet\/[\w-]+\.test\.mjs$/, k + ": un solo servicio");
  assert.match(uno, /^on:\n {2}workflow_call:\n/m); assert.equal(uno.match(/^ {6}resultado: /gm).length, 1); assert.ok(uno.includes("resultado: ${{ steps.resumen.outputs.resultado }}"));
  assert.ok(uno.includes("if: ${{ !cancelled() && needs.ejecutar.result == 'success' && needs.ejecutar.outputs.resultado == 'aprobada' }}"), "solo se certifica si está aprobada"); assert.match(uno, /resumen\.mjs .* --externo\n/);
  assert.doesNotMatch(y["pruebas.yml"] + y["supabase-real.yml"], /--externo/, "en las obligatorias, omitida es un fallo");
});
/** Un informe entero, con salidas de verdad en unas filas y sin nada en las demás. */
const EJECUCION = (cambios = {}) => ({ flujo: "pruebas.yml", url: "https://github.com/x/y/actions/runs/1", commit: C, evento: "push", fecha: "2026-12-30T10:00:00Z", trabajos: GITHUB.filter((p) => p.flujo === "pruebas.yml").map((p) => ({ nombre: p.trabajo, fin: "success", en: "ubuntu-24.04", nota: nota("aprobada", "9 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas", H), ...cambios[p.trabajo] })) });
const escribir = (d) => `# x\n\n<!-- generado -->\n${cuerpo({ commit: C, h: H, salidas: { enl: detalle(completa("enl")) }, ejecuciones: [EJECUCION()], ...d })}\n<!-- fin de la parte generada -->\n`;
test("RESULTADOS.md: separa local, GitHub y servicios externos, y dice de cada una el commit y el entorno", () => {
  const md = escribir(), sec = (n) => md.split(`\n## ${n}`)[1].split("\n## ")[0], [uno, dos, tres, cuatro] = [1, 2, 3, 4].map(sec);
  assert.match(uno, /\| `npm run test:enlaces` \| \*\*Aprobada\*\*: .* \| Windows, Node 26 \| 2026-12-30 10:00 \| `ccccccc` \|/); assert.match(uno, /\| `npm test` \| \*\*NO EJECUTADA\*\* \| — \| — \|/);
  assert.match(dos, /`npm run test:extensiones` \(base de Supabase 15[\d.]+\) \| \*\*Aprobada\*\*: 9 aprobadas.* \| \[GitHub Actions, ubuntu-24\.04\]\(https:\/\/github\.com\/x\/y\/actions\/runs\/1\) \| 2026-12-30 10:00 \| `ccccccc` \|/, "lo que solo puede ejecutar GitHub sale aprobado, no como sin ejecutar"); assert.doesNotMatch(cuatro, /test:extensiones/);
  assert.match(cuatro, /`npm test`, en este ordenador: \*\*NO EJECUTADA\*\*\. Sí está aprobada en GitHub/); assert.match(cuatro, /\*\*Supabase real\*\*, en este ordenador: \*\*NO EJECUTADA\*\*\. \*\*No está aprobada en ningún sitio/); for (const p of ["Ministerio", "Photon", "OSRM", "Importación real", "Google FCM", "Web publicada", "Supabase real"]) assert.ok(tres.includes(`| ${p} |`), p);
  // qué servicios han respondido: solo lo dice si la prueba está aprobada entera
  const con = (k, n) => escribir({ salidas: { enl: detalle(completa("enl")), [k]: `COMMIT ${C}\nORDEN x\nENTORNO\nSISTEMA Windows, Node 26\nFECHA 2026-12-30T10:00:00Z\nℹ pass ${n[0]}\nℹ fail 0\nℹ skipped ${n[1]}\nℹ cancelled 0\nSALIDA 0` } });
  assert.match(tres, /- \*\*Photon\*\*: \*\*no se ha comprobado en ningún sitio\*\*/); assert.match(con("pho", [1, 0]), /- \*\*Photon\*\*: ha respondido y se ha comprobado entero en este ordenador\./); assert.match(con("pub", [4, 1]), /- \*\*Web publicada\*\*: solo en parte \(en este ordenador\): \*\*no está comprobado\*\*/); assert.match(con("pho", [0, 1]), /- \*\*Photon\*\*: \*\*no se ha comprobado/);
  assert.deepEqual(incoherencias(md, () => H), []); assert.deepEqual(leerInforme(md).ejecuciones, [EJECUCION()]);
});
test("RESULTADOS.md: cualquier cifra cambiada a mano, fila borrada o commit de otro código se detecta", () => {
  const md = escribir(), mal = (x, h) => { if (!h) assert.notEqual(x, md, "no ha cambiado nada"); assert.notDeepEqual(incoherencias(x, h || (() => H)), []); };
  mal(md.replace("| `npm test` | **NO EJECUTADA**", "| `npm test` | **Aprobada**: 200 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas")); mal(md.replace(/\| `npm run test:seguridad`.*\n/, "")); mal(md.replace("| Windows, Node 26 |", "| Linux |")); mal(md.replace("en este ordenador: **NO EJECUTADA**", "en este ordenador: **NO COMPROBADA**"));
  mal(md.replace(/9 aprobadas/, "19 aprobadas")); mal(md.replace("### Local enl", "### Local npm")); mal(md, () => "b".repeat(64)); mal(md, () => { throw new Error("no existe ese commit"); }); mal("# vacío\n");
});
test("informe: un resultado de GitHub solo es aprobado si el trabajo acaba bien, sus cifras lo dicen y es de este código", () => {
  const p = GITHUB.find((x) => x.orden === "npm run test:extensiones"), de = (c, h = H) => deGitHub(p, [EJECUCION({ [p.trabajo]: c })], h).e, bien = "9 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas";
  assert.equal(de({}), "aprobada"); assert.equal(deGitHub(p, [], H).e, "no-ejecutada"); assert.equal(de({ fin: "skipped", nota: "" }), "no-ejecutada"); assert.equal(de({ fin: "cancelled" }), "cancelada"); assert.equal(de({ fin: "failure" }), "fallo", "la nota dice aprobada, pero el trabajo no"); assert.equal(de({ nota: "" }), "no-comprobada"); assert.equal(de({ fin: "failure", nota: "" }), "fallo");
  assert.equal(de({}, "b".repeat(64)), "no-comprobada", "de otro código"); assert.equal(de({ fin: "failure", nota: nota("fallo", "8 aprobadas, 1 fallidas", H) }), "fallo"); assert.equal(de({ nota: nota("no-comprobada", bien, H) }), "no-comprobada"); assert.equal(de({ nota: nota("inventada", bien, H) }), "fallo"); assert.equal(de({ fin: "timed_out", nota: "" }), "fallo");
  const e = GITHUB.find((x) => x.servicio === "Photon"), ext = (n, fin) => deGitHub(e, [{ flujo: e.flujo, url: "u", commit: C, trabajos: [{ nombre: e.trabajo, fin: "success", en: "x", nota: nota(n, bien, H) }, { nombre: e.certifica, fin }] }], H).e;
  assert.equal(ext("aprobada", "success"), "aprobada"); assert.equal(ext("aprobada", "skipped"), "no-comprobada", "sin el trabajo que certifica"); assert.equal(ext("no-comprobada", "skipped"), "no-comprobada");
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
