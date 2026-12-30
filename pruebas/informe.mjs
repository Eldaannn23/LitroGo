// Escribe la tabla y el detalle de pruebas/RESULTADOS.md a partir de las salidas guardadas. Nada se escribe a mano: una prueba
// omitida, fallida, sin salida o de OTRO código no puede aparecer como aprobada (lo comprueba pruebas/informe.test.mjs).
//   node pruebas/informe.mjs ejecutar salidas/npm.txt npm test    lanza la orden y guarda su salida con la huella del código
//   node pruebas/informe.mjs salidas                              escribe el informe; las claves de los archivos son las de ORDENES
//   npm run test:informe                                          ¿es el informe de este código? (también en cada PR)
// La huella resume el contenido de todos los archivos guardados en git menos el propio informe: un commit no puede llevar dentro
// su propio número, y así se sabe que el commit que solo añade el informe tiene exactamente el código probado.
import { readFileSync, writeFileSync, existsSync, createWriteStream, mkdirSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

// clave del archivo, orden, qué es y, si hace falta, algo que su salida tiene que decir para no confundirla con otra
export const ORDENES = [
  ["ci", "npm ci", "En una copia limpia"],
  ["npm", "npm test", "**Simulado**: Supabase, Ministerio y mapas, sin salida a internet. Chrome, Deno y el código son los de verdad"],
  ["tipos", "npm run test:tipos", "Tipos de la Edge Function"],
  ["enl", "npm run test:enlaces", "Enlaces, archivos y textos"],
  ["seg", "npm run test:seguridad", "Secretos, versiones, firmas y flujos de GitHub"],
  ["pg15", "npm run test:postgres (PostgreSQL 15)", "PostgreSQL **real**, varias conexiones a la vez. **No es Supabase**", /^Base de datos: PostgreSQL 15\./m],
  ["pg17", "npm run test:postgres (PostgreSQL 17)", "Igual", /^Base de datos: PostgreSQL 17\./m],
  ["pg18", "npm run test:postgres (PostgreSQL 18)", "Igual", /^Base de datos: PostgreSQL 18\./m],
  ["audit", "npm audit", "Busca fallos conocidos en las librerías. Se consulta en internet: vale para el día de la prueba"],
  ["oct", "RELOJ=2026-10-25T00:30:00Z npm run test:web", "La hora repetida de octubre. Servicios simulados", /^ENTORNO .*RELOJ=2026-10-25T00:30:00Z/m],
  ["mar", "RELOJ=2026-03-29T01:00:30Z npm run test:web", "Recién saltada la hora de marzo. Servicios simulados", /^ENTORNO .*RELOJ=2026-03-29T01:00:30Z/m],
  ["api", "npm run test:api", "Ministerio, Photon y OSRM **reales**"],
  ["imp", "npm run test:importacion", "Lista **real** del Ministerio y función real en PostgreSQL 17 **real**. No es Supabase", /^Base de datos: PostgreSQL 17\./m],
  ["push", "npm run test:push", "Aviso **real** por Google (FCM) a un Chrome temporal; la base de datos es simulada"],
  ["rama", "PUBLICADA=http://localhost… npm run test:publicada", "Esta rama servida **en local**, con los servicios **reales**", /^ENTORNO .*PUBLICADA=http:\/\/(localhost|127\.)/m],
  ["pub", "npm run test:publicada", "La web **publicada hoy**, que es la de `main`: todavía no lleva esta rama", /^ENTORNO$/m],
  ["ext", "npm run test:extensiones", "Base oficial de Supabase con pg_cron, pg_net y Vault. Aquí no hay Docker: se ejecuta en GitHub (pestaña *Checks* del PR)"],
  ["sup", "npm run test:supabase", "Un proyecto **real** de Supabase"],
];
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
/** El resultado, sacado solo de la salida del programa. */
export function frase(txt, orden = "") {
  if (!txt?.trim()) return "**NO EJECUTADA**";
  const n = contar(txt), salida = txt.match(/^SALIDA (\d+)/m)?.[1];
  if (orden === "npm audit") { const v = vulnerabilidades(txt); return v === null ? "**FALLO** (no ha dicho cuántas vulnerabilidades hay)" : v || salida !== "0" ? `**FALLO: ${v} vulnerabilidades** (código ${salida ?? "desconocido"})` : "**0 vulnerabilidades**"; }
  if (n && !n.bien && !n.mal && !n.canceladas && /NO EJECUTADA/.test(txt)) return `**NO EJECUTADA: ${n.omitidas} omitidas, ninguna aprobada**`;
  if (!n) return salida === "0" && !/^ℹ /m.test(txt) ? "**Correcto**" : `**FALLO** (${salida === undefined ? "no ha terminado" : "código " + salida})`;
  const resto = `${n.bien} aprobadas, ${n.omitidas} omitidas`;
  return { aprobada: `**${n.bien} aprobadas, 0 fallos, 0 omitidas**`, "no-comprobada": `**NO COMPROBADA: ${n.omitidas} omitidas sin ejecutar**, ${n.bien} aprobadas`, "no-ejecutada": "**NO EJECUTADA**",
    cancelada: `**CANCELADA: ${n.canceladas} canceladas**, ${resto}`, fallo: n.mal ? `**FALLO: ${n.mal} fallos**, ${resto}${n.canceladas ? `, ${n.canceladas} canceladas` : ""}` : `**FALLO** (código ${salida ?? "desconocido"})` }[estado(n, salida === "0")];
}
export const detalle = (txt) => [...new Set(txt.split(/\r?\n/).filter((l) => /^\s*(✔|✖|﹣)|^ℹ (pass|fail|skipped|cancelled) |^SALIDA|vulnerabilit|Base de datos: |Precios oficiales|aviso recibido|⚠|^   \{/.test(l) && !/failing tests/.test(l)).map((l) => l.replace(/ \([\d.]+ms\)/, "").trimEnd()))].join("\n");

/** Lo que no cuadra dentro del informe: una fila que falta o que no dice lo mismo que su detalle. */
export function incoherencias(md) {
  const de = (orden) => md.split(`\n### ${orden}\n\n\`\`\`\n`)[1]?.split("\n```")[0] || "", fila = (orden) => md.split("\n").find((l) => l.startsWith(`| \`${orden}\` |`));
  return ORDENES.map((x) => x[1]).filter((orden) => fila(orden)?.split(" | ")[1] !== frase(de(orden), orden));
}
/** La huella del código de un commit: el contenido de todos sus archivos, menos el informe. */
export function huella(git = gitAqui, commit = "HEAD") {
  const l = git("ls-tree", "-r", commit).split("\n").filter((x) => x && !x.endsWith("\tpruebas/RESULTADOS.md"));
  if (!l.length) throw new Error("no hay archivos en " + commit); return createHash("sha256").update(l.join("\n")).digest("hex");
}
const gitAqui = (...a) => execFileSync("git", a, { encoding: "utf8", cwd: new URL("..", import.meta.url) }).trim();
/** Lo mismo, asegurándose de que lo que hay en la carpeta es lo que hay en el commit. */
function huellaLimpia() {
  const cambios = gitAqui("status", "--porcelain").split("\n").filter((l) => l && !/RESULTADOS\.md$/.test(l)); if (cambios.length) throw new Error("Hay cambios sin guardar en git: no se sabría de qué código es el resultado.\n" + cambios.join("\n"));
  return huella();
}
/** Por qué esta salida NO vale para esa fila, o null si vale. Lleva la huella al empezar y al terminar: si se ha cambiado algo a mitad, no vale. */
export function noVale(txt, h, [, orden, , tieneQueDecir]) {
  const l = [...txt.matchAll(/^HUELLA (\w+)\r?$/gm)].map((m) => m[1]), hecha = txt.match(/^ORDEN (.*?)\r?$/m)?.[1], pedida = orden.replace(/ \(.*\)$/, "").replace(/^\w+=\S+ /, "");
  if (l.length !== 2 || l.some((x) => x !== h)) return "la salida no es de este código, no ha terminado o el código ha cambiado a mitad";
  if (hecha !== pedida && !hecha?.startsWith(pedida + " -- ")) return `es la salida de "${hecha}"`;
  return tieneQueDecir && !tieneQueDecir.test(txt) ? "se ha ejecutado con otra configuración" : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [modo, archivo, ...orden] = process.argv.slice(2), md = new URL("./RESULTADOS.md", import.meta.url), informe = () => readFileSync(md, "utf8").replaceAll("\r\n", "\n");
  if (modo === "ejecutar") {
    const h = huellaLimpia(); mkdirSync(dirname(archivo), { recursive: true }); const f = createWriteStream(archivo); f.write(`HUELLA ${h}\nORDEN ${orden.join(" ")}\nENTORNO${["RELOJ", "PUBLICADA"].filter((k) => process.env[k]).map((k) => ` ${k}=${process.env[k]}`).join("")}\n`);
    const p = spawn(orden.join(" "), { shell: true, stdio: ["ignore", "pipe", "pipe"] }); for (const x of [p.stdout, p.stderr]) x.pipe(f, { end: false });
    p.on("close", (c) => { let fin; try { fin = `HUELLA ${huellaLimpia()}`; } catch (e) { fin = e.message; } f.end(`\nSALIDA ${c ?? 1}\n${fin}\n`, () => { console.log(archivo, "→", frase(readFileSync(archivo, "utf8"), orden.join(" "))); process.exit(c ?? 1); }); });
  } else if (modo === "comprobar") {
    const mal = incoherencias(informe()); if (mal.length) { console.error("El informe no cuadra con sus propios detalles: " + mal.join(", ")); process.exitCode = 1; }
    const h = huella(), suya = informe().match(/^Huella del código: `(\w+)`$/m)?.[1];
    if (suya !== h) { console.error(`pruebas/RESULTADOS.md no es de este código: lleva la huella ${suya} y la de ahora es ${h}.\nHay que repetir las pruebas y volver a escribirlo (se explica al principio de pruebas/informe.mjs).`); process.exitCode = 1; }
    else if (!mal.length) console.log("pruebas/RESULTADOS.md es de este código: " + h);
  } else {
    const h = huellaLimpia(), commit = gitAqui("log", "-1", "--format=%H", "--", ".", ":(exclude)pruebas/RESULTADOS.md");
    if (huella(gitAqui, commit) !== h) throw new Error("la huella del commit " + commit + " no es la del código");
    const leer = (fila) => { const x = `${modo}/${fila[0]}.txt`; if (!existsSync(x)) return ""; const t = readFileSync(x, "utf8"), mal = noVale(t, h, fila); if (mal) console.log(`${fila[0]}: no cuenta, ${mal}`); return mal ? "" : t; };
    const l = ORDENES.map((fila) => ({ orden: fila[1], que: fila[2], txt: leer(fila) }));
    const cuerpo = `<!-- generado -->\nCódigo probado: commit \`${commit}\`, el ${new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}, en ${process.platform === "win32" ? "Windows" : process.platform} con Node ${process.versions.node} y Google Chrome.\n\nHuella del código: \`${h}\`\n\nEl commit que añade este informe es posterior y solo cambia este archivo. La huella lo demuestra: es la de todos los demás archivos, cada salida la lleva al empezar y al terminar, y GitHub la compara en cada PR (\`npm run test:informe\`). Tabla y detalle generados por \`pruebas/informe.mjs\`.\n\n| Orden | Resultado | Real o simulado |\n| --- | --- | --- |\n`
      + l.map((x) => `| \`${x.orden}\` | ${frase(x.txt, x.orden)} | ${x.que} |`).join("\n") + "\n\n## Detalle\n\n" + l.filter((x) => x.txt).map((x) => `### ${x.orden}\n\n\`\`\`\n${detalle(x.txt)}\n\`\`\`\n`).join("\n") + "<!-- fin -->";
    writeFileSync(md, readFileSync(md, "utf8").replace(/<!-- generado -->[\s\S]*<!-- fin -->/, () => cuerpo)); l.forEach((x) => console.log(x.orden, "→", frase(x.txt, x.orden)));
  }
}
