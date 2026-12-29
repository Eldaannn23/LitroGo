// =====================================================================
// LitroGo · Edge Function "importar-precios"
// Descarga los precios oficiales del Ministerio, los guarda en la base
// de datos y marca las alertas cumplidas (y envía avisos push si están
// configurados).
//
// Se ejecuta cada 30 minutos desde pg_cron (ver la migración 002).
// Despliegue: Supabase → Edge Functions → Deploy a new function →
//   nombre "importar-precios", pegar este archivo y desactivar
//   "Verify JWT" (la protege el secreto CRON_SECRET).
// Secretos de la función (Edge Functions → Secrets):
//   CRON_SECRET          → una cadena larga y aleatoria (la misma que en Vault)
//   VAPID_PUBLIC_KEY     → opcional, para los avisos push
//   VAPID_PRIVATE_KEY    → opcional
//   VAPID_CONTACTO       → opcional, p. ej. "mailto:hola@litrogo.es"
// La clave secreta de Supabase la pone el propio Supabase en el entorno.
// =====================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

// Dirección actual del servicio del Ministerio y, de reserva, la antigua.
// MINISTERIO_API solo se usa en las pruebas automáticas.
const APIS = Deno.env.get("MINISTERIO_API") ? [Deno.env.get("MINISTERIO_API")!] : [
  "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/",
  "https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/",
];
const MIN_ESTACIONES = Number(Deno.env.get("MIN_ESTACIONES") || 8000);   // España tiene más de 11.000
const MAX_HORAS = 24;                                                     // datos más viejos no se importan como actuales
const CAMPOS: Record<string, string> = {
  g95: "Precio Gasolina 95 E5",
  g98: "Precio Gasolina 98 E5",
  diesel: "Precio Gasoleo A",
  diesel_premium: "Precio Gasoleo Premium",
  glp: "Precio Gases licuados del petróleo",
  gnc: "Precio Gas Natural Comprimido",
  gnl: "Precio Gas Natural Licuado",
  hidrogeno: "Precio Hidrogeno",
  adblue: "Precio Adblue",
  diesel_renovable: "Precio Diésel Renovable",
};
const LOTE = 2000;

const num = (s: unknown) => {
  if (s === undefined || s === null || s === "") return null;
  const n = parseFloat(String(s).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

// "10/11/2026 9:12:44" (hora de Madrid) → instante ISO
function fechaMinisterio(txt: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec((txt || "").trim());
  if (!m) return null;   // sin fecha fiable no se importa nada
  const [, d, mes, a, h, mi, se] = m.map(Number) as unknown as number[];
  const comoUTC = Date.UTC(a, mes - 1, d, h, mi, se);
  // diferencia entre UTC y Madrid en ese momento (1 h en invierno, 2 h en verano)
  const madrid = new Date(new Date(comoUTC).toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
  const utc = new Date(new Date(comoUTC).toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(comoUTC - (madrid.getTime() - utc.getTime())).toISOString();
}

function convertir(e: Record<string, string>) {
  const lat = num(e["Latitud"]), lon = num(e["Longitud (WGS84)"]);
  if (lat === null || lon === null || lat < 27 || lat > 44.5 || lon < -18.5 || lon > 4.6) return null;
  const precios: Record<string, number> = {};
  for (const [id, campo] of Object.entries(CAMPOS)) {
    const p = num(e[campo]);
    if (p !== null && p > 0.2 && p < 9.999) precios[id] = p;
  }
  const cp = (e["C.P."] || "").trim();
  return {
    id: e["IDEESS"], rotulo: (e["Rótulo"] || "").trim().slice(0, 120), direccion: (e["Dirección"] || "").trim().slice(0, 250),
    localidad: e["Localidad"], municipio: e["Municipio"], id_municipio: e["IDMunicipio"], provincia: e["Provincia"],
    cp: /^\d{5}$/.test(cp) ? cp : "", lat, lon, horario: (e["Horario"] || "").slice(0, 300),
    tipo_venta: ["P", "R"].includes(e["Tipo Venta"]) ? e["Tipo Venta"] : "",
    margen: ["D", "I", "N"].includes(e["Margen"]) ? e["Margen"] : "",
    precios,
  };
}

function claveSecreta(): string {
  try {
    const nuevas = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    if (nuevas.default) return nuevas.default;
  } catch { /* se usa la antigua */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

// Comparación en tiempo constante: no da pistas sobre el secreto
async function mismoSecreto(a: string, b: string): Promise<boolean> {
  const h = async (t: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let dif = 0;
  for (let i = 0; i < x.length; i++) dif |= x[i] ^ y[i];
  return dif === 0;
}

// deno-lint-ignore no-explicit-any
async function descargar(): Promise<{ fecha: string; estaciones: any[]; descartadas: number }> {
  let ultimo = "sin respuesta";
  for (const url of APIS) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "LitroGo/1.1 (importador de precios)" }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) { ultimo = "Ministerio HTTP " + r.status; await r.body?.cancel(); continue; }
      const j = await r.json();
      const lista = j.ListaEESSPrecio || [];
      if (j.ResultadoConsulta !== "OK" || lista.length < MIN_ESTACIONES) { ultimo = `respuesta incompleta (${j.ResultadoConsulta}, ${lista.length} estaciones)`; continue; }
      const fecha = fechaMinisterio(j.Fecha);
      if (!fecha) { ultimo = "respuesta sin fecha válida"; continue; }
      if (Date.now() - Date.parse(fecha) > MAX_HORAS * 3600000) { ultimo = "datos antiguos: " + j.Fecha; continue; }
      const estaciones = lista.map(convertir).filter(Boolean);
      return { fecha, estaciones, descartadas: lista.length - estaciones.length };
    } catch (err) { ultimo = String((err as Error)?.message || err).slice(0, 200); }
  }
  throw new Error(ultimo);
}

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const secreto = Deno.env.get("CRON_SECRET");
  if (!secreto || !(await mismoSecreto(req.headers.get("x-litrogo-cron") || "", secreto))) return json({ error: "no autorizado" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, claveSecreta(), { auth: { persistSession: false } });
  const inicio = Date.now();
  const fallo = async (error: string, status: number) => {
    console.error("importar-precios:", error);
    await db.from("importaciones").insert({ error: error.slice(0, 500) });
    return json({ error }, status);
  };

  // 1. Descargar y validar. Si algo no cuadra, no se toca ningún precio.
  let d;
  try { d = await descargar(); } catch (err) { return fallo((err as Error).message, 502); }
  const { fecha, estaciones, descartadas } = d;

  // 2. Guardar por lotes
  let cambios = 0;
  for (let i = 0; i < estaciones.length; i += LOTE) {
    const { data, error } = await db.rpc("importar_precios", { p_datos: estaciones.slice(i, i + LOTE), p_fecha: fecha });
    if (error) return fallo(`lote ${i}: ${error.message}`, 500);
    cambios += data || 0;
  }
  const { data: retiradas, error: eCierre } = await db.rpc("cerrar_importacion", { p_fecha: fecha, p_total: estaciones.length, p_cambios: cambios });
  if (eCierre) return fallo("cierre: " + eCierre.message, 500);

  // 3. Alertas cumplidas: solo se marcan como avisadas si el aviso ha salido de verdad
  let avisadas = 0, push = 0, fallidas = 0;
  const vapidPub = Deno.env.get("VAPID_PUBLIC_KEY"), vapidPriv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (vapidPub && vapidPriv) {
    await db.rpc("rearmar_alertas");
    const { data: alertas, error } = await db.rpc("alertas_a_notificar");
    if (error) return fallo("alertas: " + error.message, 500);
    if (alertas?.length) {
      const webpush = (await import("npm:web-push@3.6.7")).default;
      webpush.setVapidDetails(Deno.env.get("VAPID_CONTACTO") || "mailto:hola@litrogo.es", vapidPub, vapidPriv);
      for (const a of alertas) {
        const { data: subs } = await db.from("suscripciones_push").select("endpoint, p256dh, auth_clave").eq("usuario_id", a.usuario_id);
        let enviada = false;
        const euros = (n: number) => Number(n).toFixed(3).replace(".", ",");
        for (const s of subs || []) {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_clave } }, JSON.stringify({
              titulo: "Bajada de precio", etiqueta: "alerta-" + a.alerta_id, url: "alertas.html",
              texto: `${a.rotulo}: ${euros(a.precio)} €/L (tu objetivo: ${euros(a.precio_objetivo)} €/L)`,
            }), { TTL: 6 * 3600, timeout: 10000 });
            enviada = true; push++;
          } catch (err) {
            const codigo = (err as { statusCode?: number })?.statusCode;
            if (codigo === 404 || codigo === 410) await db.from("suscripciones_push").delete().eq("endpoint", s.endpoint);
            else fallidas++;
          }
        }
        if (enviada) {
          await db.from("alertas").update({ ultimo_aviso_en: new Date().toISOString(), ultimo_precio: a.precio }).eq("id", a.alerta_id);
          avisadas++;
        }
      }
    }
  }
  return json({ ok: true, fecha, estaciones: estaciones.length, descartadas, cambios, retiradas, avisadas, push, fallidas, ms: Date.now() - inicio });
});
