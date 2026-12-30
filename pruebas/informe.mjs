// Escribe pruebas/RESULTADOS.md a partir de pruebas que se han ejecutado de verdad. Nada de lo generado se escribe a mano, y una
// prueba omitida, fallida, sin ejecutar, a medias o de OTRO código no puede salir como aprobada (pruebas/informe.test.mjs).
//   node pruebas/informe.mjs ejecutar salidas npm       lanza la orden de esa clave (las de LOCALES) y guarda su salida
//   node pruebas/informe.mjs github salidas 123 456     guarda los resultados de esas ejecuciones de GitHub Actions (públicos, sin claves)
//   node pruebas/informe.mjs escribir salidas           escribe el informe
//   npm run test:informe                                ¿es el informe de este código, y dice lo mismo que su detalle? (en cada PR)
//
// De qué código es: la huella resume el contenido de todos los archivos de git menos el propio informe. Un commit no puede llevar
// dentro su propio número; así se sabe que el commit que solo añade el informe tiene exactamente el código probado.
//
// Que esté completa: solo se lanza la orden exacta de LOCALES, sin argumentos y con un entorno limpio (NODE_OPTIONS también puede filtrar
// pruebas). Después se comprueba que la salida es de esa orden, de una sola ejecución, y que están todas las pruebas de sus archivos.
// Esto evita errores y descuidos; quien quiera falsificar una salida a mano puede hacerlo, y por eso las de GitHub llevan su enlace.
import { readFileSync, writeFileSync, existsSync, createWriteStream, mkdirSync, readdirSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { release } from "node:os";
import { pathToFileURL } from "node:url";

const RAIZ = new URL("../", import.meta.url), NO_SUPA = "**No es Supabase**", OCULTA = "(puesta)";
const guiones = JSON.parse(readFileSync(new URL("package.json", RAIZ), "utf8")).scripts;

/* Lo que se ejecuta en este ordenador. "entorno": las ÚNICAS variables de LitroGo que puede llevar. Un texto se pone solo; una expresión
   la tiene que cumplir lo que haya puesto; OCULTA apunta que está, pero no su valor. "dice": algo que tiene que salir en la salida. */
const pg = (v) => ({ clave: "pg" + v, orden: "npm run test:postgres", nota: `PostgreSQL ${v}`, entorno: { PG_PRUEBAS: OCULTA }, dice: new RegExp(`^Base de datos: PostgreSQL ${v}\\.`, "m"), que: `PostgreSQL **real**, con varias conexiones a la vez. ${NO_SUPA}` });
const reloj = (clave, hora, que) => ({ clave, orden: "npm run test:web", nota: hora, entorno: { RELOJ: hora }, que: que + ". Servicios simulados" });
export const LOCALES = [
  { clave: "ci", orden: "npm ci", que: "Instalación en una copia limpia" },
  { clave: "npm", orden: "npm test", que: "**Simulado**: Supabase, Ministerio y mapas, sin salida a internet. Chrome, Deno y el código son los de verdad" },
  { clave: "tipos", orden: "npm run test:tipos", que: "Tipos de la Edge Function" },
  { clave: "enl", orden: "npm run test:enlaces", que: "Enlaces, archivos y textos" },
  { clave: "seg", orden: "npm run test:seguridad", que: "Secretos, versiones, firmas y flujos de GitHub" },
  pg(15), pg(17), pg(18),
  { clave: "audit", orden: "npm audit", que: "Busca fallos conocidos en las librerías. Se consulta en internet: vale para el día de la prueba" },
  reloj("oct", "2026-10-25T00:30:00Z", "La hora repetida de octubre"), reloj("mar", "2026-03-29T01:00:30Z", "Recién saltada la hora de marzo"),
  { clave: "min", servicio: "Ministerio", orden: "npm run test:ministerio", que: "La lista de precios **real**" },
  { clave: "pho", servicio: "Photon", orden: "npm run test:photon", que: "Buscador de direcciones **real**" },
  { clave: "osrm", servicio: "OSRM", orden: "npm run test:osrm", que: "Distancias por carretera **reales**" },
  { clave: "imp", servicio: "Importación real", orden: "npm run test:importacion", nota: "PostgreSQL 17", entorno: { PG_PRUEBAS: OCULTA }, dice: /^Base de datos: PostgreSQL 17\./m, que: `La lista **real** del Ministerio con la función real, en PostgreSQL. ${NO_SUPA}` },
  { clave: "push", servicio: "Google FCM", orden: "npm run test:push", que: "Un aviso **real** a un Chrome temporal; la base de datos es simulada" },
  { clave: "pub", servicio: "Web publicada", orden: "npm run test:publicada", que: "La web **publicada hoy**, que es la de `main`: no lleva esta rama hasta que se fusione" },
  { clave: "rama", servicio: "Esta rama, servida en local", orden: "npm run test:publicada", nota: "PUBLICADA=http://localhost…", entorno: { PUBLICADA: /^http:\/\/(localhost|127\.0\.0\.1)[:/]/ }, que: "Las páginas de esta rama con los servicios **reales**" },
  { clave: "sup", servicio: "Supabase real", orden: "npm run test:supabase", entorno: { SUPABASE_URL: OCULTA, SUPABASE_CLAVE_PUBLICA: OCULTA, SUPABASE_CLAVE_SERVIDOR: OCULTA }, que: "Un proyecto **real** de Supabase: su API, Auth y permisos" },
];
/* Lo que se ejecuta en GitHub. La orden no hace falta comprobarla en la salida: está en el flujo, y el flujo entra en la huella. */
const EXT = "Base de datos oficial de Supabase con `pg_cron`, `pg_net` y Vault **reales**. No es un proyecto de Supabase", MIG = (v) => ({ flujo: "pruebas.yml", trabajo: `Migraciones, permisos y concurrencia (PostgreSQL ${v})`, orden: "npm run test:postgres", nota: `PostgreSQL ${v}`, que: `PostgreSQL **real**. ${NO_SUPA}` });
const PROG = (v) => ({ flujo: "pruebas.yml", trabajo: `Programación con pg_cron, pg_net y Vault (base de Supabase ${v})`, orden: "npm run test:extensiones", nota: `base de Supabase ${v}`, que: EXT });
const fuera = (servicio) => ({ flujo: "servicios-externos.yml", trabajo: servicio + " / Ejecutar (no certifica)", certifica: servicio + " / Comprobado", servicio });
export const GITHUB = [
  { flujo: "pruebas.yml", trabajo: "npm test", orden: "npm test", que: "Lo mismo que en local, en Linux" }, { flujo: "pruebas.yml", trabajo: "npm run test:tipos", orden: "npm run test:tipos", que: "Tipos de la Edge Function" },
  { flujo: "pruebas.yml", trabajo: "Enlaces y archivos", orden: "npm run test:enlaces", que: "Enlaces, archivos y textos" }, { flujo: "pruebas.yml", trabajo: "Seguridad", orden: "npm run test:seguridad", que: "Secretos, versiones, firmas y flujos" },
  { flujo: "pruebas.yml", trabajo: "npm audit", orden: "npm audit", que: "Fallos conocidos en las librerías" }, MIG(15), MIG(17), MIG(18), PROG("15.20.0.013"), PROG("17.12.0.013"),
  ...["Ministerio", "Photon", "OSRM", "Importación real", "Google FCM", "Web publicada"].map(fuera),
];
/** Todas las variables que cambian lo que hacen las pruebas o la función. Las que no pida la prueba no se le pasan. */
export const VARIABLES = ["RELOJ", "PUBLICADA", "PG_PRUEBAS", "PG_SUPABASE", "SUPABASE_URL", "SUPABASE_CLAVE_PUBLICA", "SUPABASE_CLAVE_SERVIDOR", "SUPABASE_SIMULADO", "SUPABASE_WEB", "SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY",
  "SB_REGION", "MINISTERIO_API", "MIN_ESTACIONES", "MAX_MS", "LOTE", "CRON_SECRET", "PUSH_FALSO", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_CONTACTO"];

/* ---------- Leer lo que dice un programa ---------- */
/** Los totales que escribe node --test al terminar, o null si no están. "todo" son pruebas sin escribir: cuentan como omitidas. */
export function contar(txt) {
  const n = (k) => { const m = [...(txt || "").matchAll(new RegExp(`^ℹ ${k} (\\d+)\\r?$`, "gm"))].at(-1); return m && Number(m[1]); };
  const [bien, mal, sin, canceladas] = ["pass", "fail", "skipped", "cancelled"].map(n);
  return [bien, mal, sin, canceladas].includes(undefined) ? null : { bien, mal, omitidas: sin + (n("todo") || 0), canceladas };
}
/** Una sola palabra. Solo es "aprobada" si ha terminado bien, con alguna prueba, y ninguna fallida, cancelada ni omitida. */
export function estado(n, haAcabadoBien) {
  if (!n) return "no-ejecutada";
  if (n.mal || n.canceladas) return n.mal ? "fallo" : "cancelada";
  if (!haAcabadoBien) return "fallo";
  return n.omitidas ? "no-comprobada" : n.bien ? "aprobada" : "no-ejecutada";
}
/** Cuántas dice npm audit que hay, o null si no lo ha dicho (por ejemplo, porque no ha podido consultarlo). */
export function vulnerabilidades(txt) { const m = (txt || "").match(/^(?:found )?(\d+) (?:\w+ severity )?vulnerabilit(?:y|ies)\b/m); return m && Number(m[1]); }
const totales = (n) => `${n.bien} aprobadas, ${n.mal} fallidas, ${n.omitidas} omitidas, ${n.canceladas} canceladas`;
const TITULO = { aprobada: "Aprobada", fallo: "FALLIDA", cancelada: "CANCELADA", "no-comprobada": "NO COMPROBADA", "no-ejecutada": "NO EJECUTADA" };
/** El resultado de una salida, sacado solo de ella: { e: estado, dice: con qué cifras }. */
export function resultado(txt, orden = "") {
  if (!txt?.trim()) return { e: "no-ejecutada", dice: "" };
  const n = contar(txt), salida = [...txt.matchAll(/^SALIDA (\d+)\r?$/gm)].at(-1)?.[1], codigo = salida === undefined ? "no ha terminado" : "código " + salida;
  if (orden === "npm audit") { const v = vulnerabilidades(txt); return v === null ? { e: "fallo", dice: "no ha dicho cuántas vulnerabilidades hay" } : { e: v || salida !== "0" ? "fallo" : "aprobada", dice: v || salida === "0" ? v + " vulnerabilidades" : `${v} vulnerabilidades, ${codigo}` }; }
  if (!n) return salida === "0" && !/^ℹ /m.test(txt) && !/^node --test/.test(guiones[guion(orden)] || "") ? { e: "aprobada", dice: "termina bien" } : { e: "fallo", dice: codigo };
  if (!n.bien && !n.mal && !n.canceladas && n.omitidas && /NO EJECUTADA/.test(txt)) return { e: "no-ejecutada", dice: totales(n) };
  const e = estado(n, salida === "0"); return { e, dice: totales(n) + (e === "fallo" && !n.mal ? `, ${codigo}` : "") };
}
export const frase = ({ e, dice }) => `**${TITULO[e]}**${dice ? ": " + dice : ""}`;

/* ---------- ¿Vale esta salida? ---------- */
const guion = (orden) => (orden === "npm test" ? "test" : orden.match(/^npm run ([\w:-]+)$/)?.[1]);
/** Los nombres de las pruebas escritas en los archivos de una orden. (Las que salen de un bucle, con ${…}, no se pueden saber sin ejecutarlas.) */
export function esperadas(orden, leer = (f) => readFileSync(new URL(f, RAIZ), "utf8"), enPruebas = () => readdirSync(new URL("pruebas/", RAIZ)).sort()) {
  const g = guiones[guion(orden)]; if (!/^node --test/.test(g || "")) return [];
  const archivos = g.split(" ").map((x) => x.replaceAll('"', "")).filter((x) => /\.test\.mjs$/.test(x)).flatMap((x) => (x === "pruebas/*.test.mjs" ? enPruebas().filter((f) => f.endsWith(".test.mjs")).map((f) => "pruebas/" + f) : x));
  return archivos.flatMap((f) => [...leer(f).matchAll(/^[ \t]*(?:test|prueba|it|describe)\((["'`])((?:\\.|(?!\1).)*)\1/gm)].map((m) => m[2]).filter((x) => !x.includes("${")).map((x) => x.replace(/\\(.)/g, "$1")));
}
const CABECERA = /^HUELLA (\w+)\nCOMMIT (\w+)\nORDEN (.*)\nENTORNO(.*)\nSISTEMA (.+)\nFECHA (.+)\n([^]*)\nSALIDA (\d+)\nHUELLA (\w+)\n$/;
const variables = (l) => Object.fromEntries(l.trim().split(" ").filter(Boolean).map((x) => { const i = x.indexOf("="); return [x.slice(0, i), x.slice(i + 1)]; }));
/** Por qué esta salida NO vale para esa fila, o null si vale. */
export function noVale(txt, h, commit, p, nombres = esperadas(p.orden)) {
  const m = CABECERA.exec(txt.replaceAll("\r\n", "\n")); if (!m) return "no es una salida completa: no ha terminado, o está tocada";
  const [, antes, c, orden, entorno, , , cuerpo, , despues] = m, vars = variables(entorno);
  if (antes !== h || despues !== h) return "la salida no es de este código, o el código ha cambiado a mitad";
  if (c !== commit) return "la salida dice que es del commit " + c;
  if (orden !== p.orden) return `es la salida de "${orden}"`;
  for (const [k, v] of Object.entries(vars)) { const pide = p.entorno?.[k]; if (pide === undefined || (pide instanceof RegExp ? !pide.test(v) : pide !== v)) return `se ha ejecutado con ${k}=${v}`; }
  for (const [k, v] of Object.entries(p.entorno || {})) if (v !== OCULTA && !(k in vars)) return "se ha ejecutado sin " + k;
  // npm escribe dos líneas: el nombre del guion y lo que lanza. Tienen que ser esas dos, y sin nada más que lo que pone en package.json
  const k = guion(p.orden), lanza = [...cuerpo.matchAll(/^> (.+)$/gm)].map((x) => x[1]);
  if (lanza.join("\n") !== (guiones[k] ? `${k}\n${guiones[k]}` : "")) return `lo que se ha lanzado no es exactamente su orden: ${lanza.join(" | ") || "no consta"}`;
  if ((cuerpo.match(/^ℹ tests \d+$/gm) || []).length > 1 || /^(SALIDA|HUELLA|ORDEN) /m.test(cuerpo)) return "hay más de una ejecución en la misma salida";
  const vistas = new Set(cuerpo.split("\n").map((l) => /^\s*[✔✖﹣▶] (.*?)(?: \([\d.]+ms\))?(?: # .*)?$/.exec(l)?.[1])), faltan = [...new Set(nombres)].filter((x) => !vistas.has(x));
  if (faltan.length) return `ejecución parcial: faltan ${faltan.length} de sus pruebas, como «${faltan[0]}»`;
  if (p.dice && !p.dice.test(cuerpo)) return "se ha ejecutado con otra configuración";
  return null;
}
/** El entorno con el que se lanza una prueba: el de siempre, sin nada que pueda filtrar, omitir o cambiar pruebas. */
export function entornoLimpio(p, env = process.env) {
  const limpio = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(npm_|node_|deno_|pw|playwright|test_|force_color$|no_color$)/i.test(k) && !VARIABLES.includes(k.toUpperCase())));
  // la configuración personal de npm también puede llevar "node-options" o "audit-level": solo vale la del repositorio
  for (const k of ["npm_config_userconfig", "npm_config_globalconfig"]) limpio[k] = `${RAIZ.pathname.replace(/^\/([A-Z]:)/i, "$1")}no-existe-${k}`;
  const puesto = {};
  for (const [k, pide] of Object.entries(p.entorno || {})) { const v = typeof pide === "string" && pide !== OCULTA ? pide : env[k]; if (v) { limpio[k] = v; puesto[k] = pide === OCULTA ? OCULTA : v; } }
  return { env: limpio, puesto };
}

/* ---------- La huella ---------- */
const gitAqui = (...a) => execFileSync("git", a, { encoding: "utf8", cwd: RAIZ, stdio: ["ignore", "pipe", "pipe"] }).trim();
/** El contenido de todos los archivos de un commit, menos el informe. */
export function huella(git = gitAqui, commit = "HEAD") {
  const l = git("ls-tree", "-r", commit).split("\n").filter((x) => x && !x.endsWith("\tpruebas/RESULTADOS.md"));
  if (!l.length) throw new Error("no hay archivos en " + commit); return createHash("sha256").update(l.join("\n")).digest("hex");
}
/** Lo mismo, asegurándose de que lo que hay en la carpeta es lo que hay en el commit. */
function codigo() {
  const cambios = gitAqui("status", "--porcelain").split("\n").filter((l) => l && !/RESULTADOS\.md$/.test(l)); if (cambios.length) throw new Error("Hay cambios sin guardar en git: no se sabría de qué código es el resultado.\n" + cambios.join("\n"));
  const h = huella(), commit = gitAqui("log", "-1", "--format=%H", "--", ".", ":(exclude)pruebas/RESULTADOS.md");
  if (huella(gitAqui, commit) !== h) throw new Error("la huella del commit " + commit + " no es la del código"); return { h, commit };
}

/* ---------- GitHub ---------- */
/** Lo que .github/resumen.mjs deja escrito en cada trabajo, a la vista de cualquiera: el resultado, sus cifras y de qué código es. */
export const nota = (e, dice, h) => `RESULTADO ${e} · ${dice || "sin cifras"} · código ${h}`;
const NOTA = /^RESULTADO ([\w-]+) · (.+) · código (\w+)$/;
/** El resultado de un trabajo de GitHub. Hacen falta las dos cosas: que haya terminado bien y que sus cifras lo digan. */
export function deGitHub(p, ejecuciones, h) {
  const run = ejecuciones.find((x) => x.flujo === p.flujo), t = run?.trabajos.find((x) => x.nombre === p.trabajo); if (!t || t.fin === "skipped") return { e: "no-ejecutada", dice: "" };
  const m = NOTA.exec(t.nota || ""), de = { run, t };
  if (t.fin === "cancelled") return { e: "cancelada", dice: "", ...de };
  if (!m) return { e: t.fin === "success" ? "no-comprobada" : "fallo", dice: "no ha dejado escrito su resultado", ...de };
  if (m[3] !== h) return { e: "no-comprobada", dice: "su resultado es de otro código", ...de };
  if ((m[1] === "aprobada" && t.fin !== "success") || !(m[1] in TITULO)) return { e: "fallo", dice: m[2], ...de };
  if (m[1] === "aprobada" && p.certifica && run.trabajos.find((x) => x.nombre === p.certifica)?.fin !== "success") return { e: "no-comprobada", dice: m[2] + ", sin certificar", ...de };
  return { e: m[1], dice: m[2], ...de };
}
async function pedirGitHub(repo, id) {
  const api = async (r) => { const x = await fetch(`https://api.github.com/repos/${repo}/${r}`, { headers: { Accept: "application/vnd.github+json" } }); if (!x.ok) throw new Error(`GitHub contesta ${x.status} a ${r}`); return x.json(); };
  const r = await api("actions/runs/" + id), { jobs, total_count } = await api(`actions/runs/${id}/jobs?per_page=100`); if (jobs.length !== total_count) throw new Error("faltan trabajos en la respuesta de GitHub"); if (r.status !== "completed") throw new Error(`la ejecución ${id} todavía no ha terminado`);
  const trabajos = []; for (const j of jobs) trabajos.push({ nombre: j.name, fin: j.conclusion, en: j.labels.join(" "), nota: j.conclusion === "skipped" ? "" : (await api(`check-runs/${j.id}/annotations`)).map((a) => a.message).find((x) => NOTA.test(x)) || "" });
  return { flujo: r.path.split("/").pop(), url: r.html_url, commit: r.head_sha, evento: r.event, fecha: r.run_started_at, trabajos };
}

/* ---------- El informe ---------- */
const ORDEN_DE = (p) => `\`${p.orden}\`${p.nota ? ` (${p.nota})` : ""}`, corto = (c) => `\`${c.slice(0, 7)}\``, dia = (f) => f.slice(0, 16).replace("T", " ");
export const detalle = (txt) => { const l = txt.split(/\r?\n/), cab = l.slice(1, 6); return [...cab, ...new Set(l.slice(6).filter((x) => /^\s*(✔|✖|﹣)|^ℹ (pass|fail|skipped|cancelled|todo) |^SALIDA|vulnerabilit|Base de datos: |Precios oficiales|aviso recibido|⚠|^   \{/.test(x) && !/failing tests/.test(x)).map((x) => x.replace(/ \([\d.]+ms\)/, "").trimEnd()))].join("\n"); };
const cab = (txt, k) => txt.match(new RegExp(`^${k} (.*)$`, "m"))?.[1] || "";
/** Toda la parte generada. Sale solo de { commit, h, salidas: {clave: detalle}, ejecuciones }, que es lo mismo que se puede volver a leer del informe. */
export function cuerpo({ commit, h, salidas, ejecuciones }) {
  const local = (p) => ({ p, ...resultado(salidas[p.clave], p.orden), en: salidas[p.clave] ? cab(salidas[p.clave], "SISTEMA") : "", c: cab(salidas[p.clave] || "", "COMMIT"), f: cab(salidas[p.clave] || "", "FECHA") });
  const alli = (p) => { const r = deGitHub(p, ejecuciones, h); return { p, ...r, en: r.t ? `[GitHub Actions, ${r.t.en}](${r.run.url})` : "", c: r.run?.commit || "", f: r.run?.fecha || "" }; };
  const locales = LOCALES.map(local), github = GITHUB.map(alli), fila = (r) => `| ${ORDEN_DE(r.p)} | ${frase(r)} | ${r.en || "—"} | ${r.f ? dia(r.f) : "—"} | ${r.c ? corto(r.c) : "—"} | ${r.p.que} |`, tabla = (l) => ["| Orden | Resultado | Entorno | Fecha (UTC) | Commit | Real o simulado |", "| --- | --- | --- | --- | --- | --- |", ...l.map(fila)].join("\n");
  const servicios = locales.filter((r) => r.p.servicio), celda = (r) => (r ? `${frase(r)}${r.f ? ` · ${dia(r.f)}` : ""}${r.c ? ` · ${corto(r.c)}` : ""}${r.t ? ` · [GitHub](${r.run.url})` : ""}` : "No se lanza ahí");
  const todas = [...locales.map((r) => ({ ...r, donde: "en este ordenador" })), ...github.map((r) => ({ ...r, donde: "en GitHub" }))], nombre = (r) => (r.p.servicio ? `**${r.p.servicio}**` : ORDEN_DE(r.p));
  const lista = (es) => { const l = todas.filter((r) => es.includes(r.e)).map((r) => { const si = todas.filter((x) => x !== r && x.e === "aprobada" && (r.p.servicio ? x.p.servicio === r.p.servicio : x.p.orden === r.p.orden && x.p.nota === r.p.nota)); return `- ${nombre(r)}, ${r.donde}: ${frase(r)}. ${si.length ? `Sí está aprobada ${si.map((x) => x.donde).join(" y ")}.` : "**No está aprobada en ningún sitio.**"}`; }); return l.join("\n") || "Ninguna."; };
  const reales = [...new Set(todas.map((r) => r.p.servicio).filter((s) => s && !/servida en local/.test(s)))], van = (s, f) => todas.filter((r) => r.p.servicio === s && f(r)).map((r) => r.donde).join(" y ");
  const respuesta = (s) => { const si = van(s, (r) => r.e === "aprobada"), aMedias = van(s, (r) => r.e !== "aprobada" && /^[1-9]\d* aprobadas/.test(r.dice)); return `- **${s}**: ${si ? `ha respondido y se ha comprobado entero ${si}` : aMedias ? `solo en parte (${aMedias}): **no está comprobado**` : "**no se ha comprobado en ningún sitio**"}.`; };
  const usadas = ejecuciones.filter((x) => GITHUB.some((p) => p.flujo === x.flujo));
  return `Código probado: commit \`${commit}\`

Huella del código: \`${h}\`

El commit que añade este informe es posterior y solo cambia este archivo. La huella lo demuestra: es la de todos los demás archivos, cada resultado la lleva, y GitHub la compara en cada PR (\`npm run test:informe\`). Todo lo que hay hasta «fin de la parte generada» lo escribe \`pruebas/informe.mjs\`.

**Aprobada** quiere decir que se han ejecutado todas sus pruebas y ninguna ha fallado ni se ha omitido. **NO COMPROBADA**: alguna se ha omitido, normalmente porque el servicio no responde desde ahí. **FALLIDA**: alguna ha fallado. **NO EJECUTADA**: no hay ningún resultado.

## 1. Ejecutadas en este ordenador

${tabla(locales.filter((r) => !r.p.servicio))}

## 2. Ejecutadas en GitHub Actions

${tabla(github.filter((r) => !r.p.servicio))}

## 3. Contra servicios externos reales

| Servicio | En este ordenador, en España | En GitHub, en Estados Unidos | Qué es |
| --- | --- | --- | --- |
${servicios.map((r) => `| ${r.p.servicio} | ${celda(r)} | ${celda(github.find((x) => x.p.servicio === r.p.servicio))} | ${ORDEN_DE(r.p)}. ${r.p.que} |`).join("\n")}

Qué servicios han respondido de verdad:

${reales.map(respuesta).join("\n")}

## 4. No ejecutadas

${lista(["no-ejecutada"])}

## 5. No comprobadas

${lista(["no-comprobada"])}

## 6. Fallidas o canceladas

${lista(["fallo", "cancelada"])}

## Detalle

${LOCALES.filter((p) => salidas[p.clave]).map((p) => `### Local ${p.clave}\n\n\`\`\`\n${salidas[p.clave]}\n\`\`\`\n`).join("\n")}
${usadas.map((x) => `### GitHub ${x.flujo}\n\n\`\`\`\n${[`URL ${x.url}`, `COMMIT ${x.commit}`, `EVENTO ${x.evento}`, `FECHA ${x.fecha}`, ...x.trabajos.map((t) => `TRABAJO ${[t.nombre, t.fin, t.en, t.nota].join(" | ")}`)].join("\n")}\n\`\`\`\n`).join("\n")}`;
}
const INICIO = "<!-- generado -->\n", FIN = "\n<!-- fin de la parte generada -->", generado = (md) => md.split(INICIO)[1]?.split(FIN)[0] ?? "";
/** Los datos con los que se escribió un informe, leídos de su detalle. */
export function leerInforme(md) {
  const g = generado(md), bloques = [...g.matchAll(/^### (Local|GitHub) (\S+)\n\n```\n([^]*?)\n```$/gm)];
  return { commit: cab(g, "Código probado: commit").replaceAll("`", ""), h: cab(g, "Huella del código:").replaceAll("`", ""), salidas: Object.fromEntries(bloques.filter((b) => b[1] === "Local").map((b) => [b[2], b[3]])),
    ejecuciones: bloques.filter((b) => b[1] === "GitHub").map((b) => ({ flujo: b[2], url: cab(b[3], "URL"), commit: cab(b[3], "COMMIT"), evento: cab(b[3], "EVENTO"), fecha: cab(b[3], "FECHA"), trabajos: [...b[3].matchAll(/^TRABAJO (.*)$/gm)].map((m) => { const [nombre, fin, en, ...n] = m[1].split(" | "); return { nombre, fin, en, nota: n.join(" | ") }; }) })) };
}
/** Lo que no cuadra: vuelve a escribir el informe a partir de su propio detalle, y tiene que salir idéntico. */
export function incoherencias(md, huellaDe = (c) => huella(gitAqui, c)) {
  const d = leerInforme(md), mal = [], a = generado(md).split("\n"), b = cuerpo(d).split("\n");
  for (let i = 0; i < Math.max(a.length, b.length) && mal.length < 5; i++) if (a[i] !== b[i]) mal.push(`línea ${i + 1} de la parte generada: ${(a[i] ?? "(falta)").slice(0, 160)}`);
  for (const [que, c] of [["el informe", d.commit], ...Object.entries(d.salidas).map(([k, s]) => [k, cab(s, "COMMIT")]), ...d.ejecuciones.map((x) => [x.flujo, x.commit])]) { let suya; try { suya = huellaDe(c); } catch { /* no está aquí */ } if (suya !== d.h) mal.push(`${que}: el commit ${c || "(ninguno)"} no tiene el código del informe`); }
  return mal;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [modo, carpeta, ...resto] = process.argv.slice(2), md = new URL("./RESULTADOS.md", import.meta.url), informe = () => readFileSync(md, "utf8").replaceAll("\r\n", "\n");
  const uso = (x) => { console.error(`${x}\nSe usa como dice al principio de pruebas/informe.mjs. Claves: ${LOCALES.map((p) => p.clave).join(", ")}`); process.exit(2); };
  if (modo === "ejecutar") {
    const p = LOCALES.find((x) => x.clave === resto[0]); if (!carpeta || !p || resto.length !== 1) uso("Hace falta una carpeta y UNA clave. No se admiten argumentos: podrían saltarse pruebas.");
    const { env, puesto } = entornoLimpio(p); for (const [k, v] of Object.entries(p.entorno || {})) if (v instanceof RegExp && !v.test(puesto[k] || "")) uso(`Falta ${k}, o no vale para ${p.clave}`);
    const { h, commit } = codigo(), archivo = `${carpeta}/${p.clave}.txt`; mkdirSync(carpeta, { recursive: true }); const f = createWriteStream(archivo);
    f.write(`HUELLA ${h}\nCOMMIT ${commit}\nORDEN ${p.orden}\nENTORNO${Object.entries(puesto).map(([k, v]) => ` ${k}=${v}`).join("")}\nSISTEMA ${process.platform === "win32" ? "Windows" : process.platform} ${release()}, Node ${process.versions.node}\nFECHA ${new Date().toISOString()}\n`);
    const hijo = spawn(p.orden, { shell: true, env, cwd: RAIZ, stdio: ["ignore", "pipe", "pipe"] }); for (const x of [hijo.stdout, hijo.stderr]) x.pipe(f, { end: false });
    hijo.on("close", (c) => { let fin; try { fin = `HUELLA ${codigo().h}`; } catch (e) { fin = e.message; } f.end(`\nSALIDA ${c ?? 1}\n${fin}\n`, () => { const t = readFileSync(archivo, "utf8"), mal = noVale(t, h, commit, p); console.log(p.clave, "→", mal ? "NO VALE: " + mal : frase(resultado(t, p.orden))); process.exit(mal ? 1 : c ?? 1); }); });
  } else if (modo === "github") {
    if (!carpeta || !resto.length || resto.some((x) => !/^\d+$/.test(x))) uso("Hacen falta una carpeta y los números de las ejecuciones");
    const repo = gitAqui("remote", "get-url", "origin").match(/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1]; mkdirSync(carpeta, { recursive: true });
    for (const id of resto) { const r = await pedirGitHub(repo, id); writeFileSync(`${carpeta}/github-${r.flujo}.json`, JSON.stringify(r, null, 1)); console.log(r.flujo, r.commit, r.trabajos.map((t) => `\n   ${t.nombre}: ${t.fin}, ${t.nota}`).join("")); }
  } else if (modo === "comprobar") {
    const h = huella(), suya = leerInforme(informe()).h, mal = incoherencias(informe());
    if (suya !== h) mal.unshift(`no es de este código: lleva la huella ${suya || "(ninguna)"} y la de ahora es ${h}. Hay que repetir las pruebas y volver a escribirlo (se explica al principio de pruebas/informe.mjs)`);
    if (mal.length) { console.error("pruebas/RESULTADOS.md no vale:\n  " + mal.join("\n  ")); process.exitCode = 1; } else console.log("pruebas/RESULTADOS.md es de este código: " + h);
  } else if (modo === "escribir" && carpeta && !resto.length) {
    const { h, commit } = codigo(), salidas = {}, ejecuciones = [];
    for (const p of LOCALES) { const x = `${carpeta}/${p.clave}.txt`; if (!existsSync(x)) continue; const t = readFileSync(x, "utf8"), mal = noVale(t, h, commit, p); if (mal) console.log(`${p.clave}: no cuenta, ${mal}`); else salidas[p.clave] = detalle(t); }
    for (const flujo of new Set(GITHUB.map((p) => p.flujo))) { const x = `${carpeta}/github-${flujo}.json`; if (!existsSync(x)) continue; const r = JSON.parse(readFileSync(x, "utf8")); let suya; try { suya = huella(gitAqui, r.commit); } catch { /* ese commit no está aquí */ } if (suya !== h) console.log(`${flujo}: no cuenta, es de otro código (${r.commit})`); else ejecuciones.push(r); }
    writeFileSync(md, informe().replace(/<!-- generado -->\n[^]*?\n<!-- fin de la parte generada -->/, () => INICIO + cuerpo({ commit, h, salidas, ejecuciones }) + FIN));
    for (const p of LOCALES) console.log("local ", p.clave, "→", frase(resultado(salidas[p.clave], p.orden))); for (const p of GITHUB) console.log("github", p.trabajo, "→", frase(deGitHub(p, ejecuciones, h)));
  } else uso("Falta qué hacer: ejecutar, github, escribir o comprobar.");
}
