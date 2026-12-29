// Escribe la tabla y el detalle de pruebas/RESULTADOS.md a partir de las salidas guardadas. Nada se escribe a mano: una prueba
// omitida, fallida o sin salida no puede aparecer como aprobada (lo comprueba pruebas/informe.test.mjs).
//   mkdir salidas; (npm test; echo "SALIDA $?") > salidas/npm.txt 2>&1; ...   y al final:   node pruebas/informe.mjs salidas
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const ORDENES = [
  ["ci", "npm ci", "En una copia limpia"],
  ["npm", "npm test", "**Simulado**: Supabase, Ministerio y mapas, sin salida a internet. Chrome, Deno y el código son los de verdad"],
  ["tipos", "npm run test:tipos", "Tipos de la Edge Function"],
  ["enl", "npm run test:enlaces", "Enlaces, archivos y textos"],
  ["seg", "npm run test:seguridad", "Secretos, versiones, firmas y flujos de GitHub"],
  ["pg15", "npm run test:postgres (PostgreSQL 15)", "PostgreSQL **real**, varias conexiones a la vez. **No es Supabase**"],
  ["pg17", "npm run test:postgres (PostgreSQL 17)", "Igual"],
  ["pg18", "npm run test:postgres (PostgreSQL 18)", "Igual"],
  ["audit", "npm audit", "Fallos conocidos en las librerías"],
  ["oct", "RELOJ=2026-10-25T00:30:00Z npm run test:web", "La hora repetida de octubre. Servicios simulados"],
  ["mar", "RELOJ=2026-03-29T01:00:30Z npm run test:web", "Recién saltada la hora de marzo. Servicios simulados"],
  ["api", "npm run test:api", "Ministerio, Photon y OSRM **reales**"],
  ["imp", "npm run test:importacion", "Lista **real** del Ministerio y función real en PostgreSQL 17 **real**. No es Supabase"],
  ["push", "npm run test:push", "Aviso **real** por Google (FCM) a un Chrome temporal; la base de datos es simulada"],
  ["rama", "PUBLICADA=http://localhost… npm run test:publicada", "Esta rama servida **en local**, con los servicios **reales**"],
  ["pub", "npm run test:publicada", "La web **publicada hoy**, que es la de `main`: todavía no lleva esta rama"],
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
/** El resultado, sacado solo de la salida del programa. */
export function frase(txt) {
  if (!txt?.trim()) return "**NO EJECUTADA**";
  const n = contar(txt), salida = txt.match(/^SALIDA (\d+)/m)?.[1];
  if (!n) return salida === "0" && !/^ℹ /m.test(txt) ? "**Correcto**" : `**FALLO** (${salida === undefined ? "no ha terminado" : "código " + salida})`;
  const resto = `${n.bien} aprobadas, ${n.omitidas} omitidas`;
  return { aprobada: `**${n.bien} aprobadas, 0 fallos, 0 omitidas**`, "no-comprobada": `**NO COMPROBADA: ${n.omitidas} omitidas sin ejecutar**, ${n.bien} aprobadas`, "no-ejecutada": "**NO EJECUTADA**",
    cancelada: `**CANCELADA: ${n.canceladas} canceladas**, ${resto}`, fallo: n.mal ? `**FALLO: ${n.mal} fallos**, ${resto}${n.canceladas ? `, ${n.canceladas} canceladas` : ""}` : `**FALLO** (código ${salida ?? "desconocido"})` }[estado(n, salida === "0")];
}
export const detalle = (txt) => [...new Set(txt.split(/\r?\n/).filter((l) => /^\s*(✔|✖|﹣)|^ℹ (pass|fail|skipped|cancelled) |^SALIDA|vulnerabilities|Precios oficiales|aviso recibido|⚠|^   \{/.test(l) && !/failing tests/.test(l)).map((l) => l.replace(/ \([\d.]+ms\)/, "").trimEnd()))].join("\n");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const carpeta = process.argv[2], md = new URL("./RESULTADOS.md", import.meta.url), git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
  const cambios = git("status", "--porcelain").split("\n").filter((l) => l && !/RESULTADOS\.md$/.test(l)); if (cambios.length) throw new Error("Hay cambios sin guardar: el informe no sabría de qué código es.\n" + cambios.join("\n"));
  const commit = git("rev-parse", "HEAD"), desde = Number(git("log", "-1", "--format=%ct")) * 1000;
  const leer = (k) => { const f = `${carpeta}/${k}.txt`; if (!existsSync(f)) return ""; if (statSync(f).mtimeMs < desde) { console.log(`${k}: la salida es anterior al código; no cuenta`); return ""; } return readFileSync(f, "utf8"); };
  const l = ORDENES.map(([k, orden, que]) => ({ orden, que, txt: leer(k) }));
  const cuerpo = `<!-- generado -->\nCódigo probado: commit \`${commit}\`, el ${new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}, en ${process.platform === "win32" ? "Windows" : process.platform} con Node ${process.versions.node} y Google Chrome. Tabla y detalle generados por \`pruebas/informe.mjs\`.\n\n| Orden | Resultado | Real o simulado |\n| --- | --- | --- |\n`
    + l.map((x) => `| \`${x.orden}\` | ${frase(x.txt)} | ${x.que} |`).join("\n") + "\n\n## Detalle\n\n" + l.filter((x) => x.txt).map((x) => `### ${x.orden}\n\n\`\`\`\n${detalle(x.txt)}\n\`\`\`\n`).join("\n") + "<!-- fin -->";
  writeFileSync(md, readFileSync(md, "utf8").replace(/<!-- generado -->[\s\S]*<!-- fin -->/, () => cuerpo)); l.forEach((x) => console.log(x.orden, "→", frase(x.txt)));
}
