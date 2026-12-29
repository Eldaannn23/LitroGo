// Escribe el resultado de un trabajo en el resumen de GitHub Actions, con el mismo criterio que pruebas/RESULTADOS.md.
//   node .github/resumen.mjs "Nombre" salida.txt ${{ job.status }} [--orden | --externo clave]
// Sale con error si algo no está aprobado: fallidas, canceladas, omitidas o sin ejecutar.
//   --orden    es una orden sin pruebas dentro (tipos, npm audit): cuenta cómo ha acabado
//   --externo  si el servicio de fuera no responde, el resultado es NO COMPROBADA: avisa y no es un fallo del código, pero
//              tampoco un aprobado: deja clave=no-comprobada, y el trabajo "Comprobado: …" no llega a ejecutarse
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { contar, estado } from "../pruebas/informe.mjs";

const [nombre, archivo, trabajo, modo, clave] = process.argv.slice(2);
if (!nombre || !archivo || !["success", "failure", "cancelled"].includes(trabajo) || ![undefined, "--orden", "--externo"].includes(modo) || (modo === "--externo") !== Boolean(clave)) { console.error("uso: resumen.mjs nombre archivo success|failure|cancelled [--orden | --externo clave]"); process.exit(2); }
const txt = existsSync(archivo) ? readFileSync(archivo, "utf8") : "", n = contar(txt);
const e = trabajo === "cancelled" ? "cancelada" : modo === "--orden" ? (!txt.trim() ? "no-ejecutada" : trabajo === "success" ? "aprobada" : "fallo") : estado(n, trabajo === "success");
const TITULO = { aprobada: "✅ Aprobada", fallo: "❌ Con fallos", cancelada: "🚫 Cancelada", "no-comprobada": "⚠️ NO COMPROBADA: hay pruebas omitidas", "no-ejecutada": "⛔ No ejecutada, o no ha llegado a terminar" };
const md = [`### ${nombre}`, "", `**${TITULO[e]}**`, ""];
if (n) md.push("| Aprobadas | Fallidas | Omitidas | Canceladas |", "| ---: | ---: | ---: | ---: |", `| ${n.bien} | ${n.mal} | ${n.omitidas} | ${n.canceladas} |`, "");
const lineas = [...new Set(txt.split(/\r?\n/).filter((l) => /^\s*(✖|﹣)|⚠/.test(l) && !/failing tests/.test(l)).map((l) => l.trim()))];
if (e !== "aprobada" && lineas.length) md.push("```", ...lineas.slice(0, 60), "```", "");
const escribir = (v, s) => (process.env[v] ? appendFileSync(process.env[v], s) : console.log(s));
escribir("GITHUB_STEP_SUMMARY", md.join("\n") + "\n");
if (clave) escribir("GITHUB_OUTPUT", `${clave}=${e}\n`);
const externa = e === "no-comprobada" && modo === "--externo";
if (e !== "aprobada") console.log(`::${externa ? "warning" : "error"} title=${nombre.replace(/[:,]/g, " ")}::${TITULO[e]}. ${lineas.slice(0, 3).join(" · ")}`);
process.exit(e === "aprobada" || externa ? 0 : 1);
