// Escribe el resultado de un trabajo en el resumen de GitHub Actions, con el mismo criterio que pruebas/RESULTADOS.md.
//   node .github/resumen.mjs "Nombre" salida.txt ${{ job.status }} [--orden | --vulnerabilidades | --externo]
// Deja además una nota pública con el resultado, sus cifras y la huella del código: de ahí las toma pruebas/informe.mjs.
// Sale con error si algo no está aprobado: fallidas, canceladas, omitidas o sin ejecutar.
//   --orden             es una orden sin pruebas dentro (tipos): cuenta cómo ha acabado
//   --vulnerabilidades  es npm audit: además tiene que haber dicho cuántas hay, y ser cero
//   --externo           si el servicio de fuera no responde, el resultado es NO COMPROBADA: avisa y no es un fallo del código,
//                       pero tampoco un aprobado: deja resultado=no-comprobada, y el trabajo "Comprobado" no llega a ejecutarse
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { contar, estado, huella, nota, vulnerabilidades } from "../pruebas/informe.mjs";

const [nombre, archivo, trabajo, modo, sobra] = process.argv.slice(2);
if (!nombre || !archivo || !["success", "failure", "cancelled"].includes(trabajo) || ![undefined, "--orden", "--vulnerabilidades", "--externo"].includes(modo) || sobra) { console.error("uso: resumen.mjs nombre archivo success|failure|cancelled [--orden | --vulnerabilidades | --externo]"); process.exit(2); }
const txt = existsSync(archivo) ? readFileSync(archivo, "utf8") : "", n = contar(txt), v = modo === "--vulnerabilidades" ? vulnerabilidades(txt) : undefined;
const e = trabajo === "cancelled" ? "cancelada" : ["--orden", "--vulnerabilidades"].includes(modo) ? (!txt.trim() ? "no-ejecutada" : trabajo === "success" && !v && v !== null ? "aprobada" : "fallo") : estado(n, trabajo === "success");
const TITULO = { aprobada: "✅ Aprobada", fallo: "❌ Con fallos", cancelada: "🚫 Cancelada", "no-comprobada": "⚠️ NO COMPROBADA: hay pruebas omitidas", "no-ejecutada": "⛔ No ejecutada, o no ha llegado a terminar" };
const md = [`### ${nombre}`, "", `**${TITULO[e]}**`, ""];
if (n) md.push("| Aprobadas | Fallidas | Omitidas | Canceladas |", "| ---: | ---: | ---: | ---: |", `| ${n.bien} | ${n.mal} | ${n.omitidas} | ${n.canceladas} |`, "");
if (v !== undefined) md.push(v === null ? "No ha dicho cuántas vulnerabilidades hay." : `Vulnerabilidades conocidas en las librerías: **${v}**`, "");
const lineas = [...new Set(txt.split(/\r?\n/).filter((l) => /^\s*(✖|﹣)|⚠/.test(l) && !/failing tests/.test(l)).map((l) => l.trim()))];
if (e !== "aprobada" && lineas.length) md.push("```", ...lineas.slice(0, 60), "```", "");
const escribir = (v, s) => (process.env[v] ? appendFileSync(process.env[v], s) : console.log(s));
escribir("GITHUB_STEP_SUMMARY", md.join("\n") + "\n");
if (modo === "--externo") escribir("GITHUB_OUTPUT", `resultado=${e}\n`);
const externa = e === "no-comprobada" && modo === "--externo";
if (e !== "aprobada") console.log(`::${externa ? "warning" : "error"} title=${nombre.replace(/[:,]/g, " ")}::${TITULO[e]}. ${lineas.slice(0, 3).join(" · ")}`);
const dice = v !== undefined ? (v === null ? "" : `${v} vulnerabilidades`) : n ? `${n.bien} aprobadas, ${n.mal} fallidas, ${n.omitidas} omitidas, ${n.canceladas} canceladas` : e === "aprobada" ? "termina bien" : "";
console.log(`::notice title=Resultado::${nota(e, dice, huella())}`);
process.exit(e === "aprobada" || externa ? 0 : 1);
