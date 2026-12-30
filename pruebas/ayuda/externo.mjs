// Peticiones a servicios de otros: distingue "no responde" (NO COMPROBADA) de "responde mal a LitroGo" (fallo).
import { test } from "node:test";
import assert from "node:assert/strict";
/* Si el servicio está caído la prueba sale como OMITIDA y con el motivo: ni es un fallo de LitroGo ni un aprobado. */
export class Caido extends Error {}
export const pedir = async (u) => {
  let r; const host = new URL(u).hostname;
  try { r = await fetch(u, { headers: { Accept: "application/json", Origin: "https://eldaannn23.github.io" }, signal: AbortSignal.timeout(50000) }); }
  catch (e) { throw new Caido(`${host} no responde (${e.name}: ${e.cause?.code || e.message})`); }
  if (r.status === 429 || r.status >= 500) throw new Caido(`${host} contesta ${r.status}`);
  assert.equal(r.status, 200, `${u}: el servicio rechaza la petición de LitroGo`);
  let txt, j; try { txt = await r.text(); } catch (e) { throw new Caido(`${host} corta la respuesta a medias (${e.name})`); }
  try { j = JSON.parse(txt); } catch { throw new Caido(`${host} no ha devuelto datos, sino: ${txt.slice(0, 60)}`); }
  return { j, cors: r.headers.get("access-control-allow-origin") };
};
export const prueba = (nombre, fn, op = {}) => test(nombre, op, async (t) => { try { await fn(t); } catch (e) { if (!(e instanceof Caido)) throw e; console.log("⚠ SERVICIO EXTERNO CAÍDO: " + e.message); t.skip("NO COMPROBADA: " + e.message); } });
