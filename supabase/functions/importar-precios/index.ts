// =====================================================================
// LitroGo · Edge Function "importar-precios"
// Descarga los precios oficiales del Ministerio, los publica de una sola
// vez (o todos o ninguno) en la base de datos y marca las alertas cumplidas (y envía avisos push si están
// configurados).
//
// Se ejecuta cada 30 minutos desde pg_cron (ver programar_importacion.sql).
// Despliegue: Supabase → Edge Functions → Deploy a new function →
//   nombre "importar-precios", pegar este archivo y desactivar
//   "Verify JWT" (la protege el secreto CRON_SECRET).
// Secretos de la función (Edge Functions → Secrets):
//   CRON_SECRET          → una cadena larga y aleatoria (la misma que en Vault)
//   VAPID_PUBLIC_KEY     → opcional, para los avisos push
//   VAPID_PRIVATE_KEY    → opcional
//   VAPID_CONTACTO       → opcional, "mailto:" y tu correo (obligatorio si usas los avisos)
// La clave secreta de Supabase la pone el propio Supabase en el entorno.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import webpush from "npm:web-push@3.6.7";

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
const LOTE = Number(Deno.env.get("LOTE") || 2000);

// Las reglas de números y fechas son las mismas que en js/calculos.js (se comparan en pruebas/auditoria.test.mjs)
const texto = (s: unknown) => String(s ?? "").replaceAll("\u0000", "").trim();   // PostgreSQL no admite el carácter nulo
const num = (s: unknown): number | null => {   // entero o nada: "1,5abc" o "1.450,5" no se aprovechan a medias
  const t = String(s ?? "").trim();
  return /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null;
};

// "10/11/2026 9:12:44" (hora de Madrid) → instante ISO, o null si la fecha no existe
const enMadrid = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
function horaMadrid(ms: number): number {   // hora de pared de Madrid, como si fuera UTC
  const p = Object.fromEntries(enMadrid.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
function fechaMinisterio(txt: unknown): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(String(txt ?? "").trim());
  if (!m) return null;   // sin fecha fiable no se importa nada
  const [d, mes, a, h, mi, se] = m.slice(1).map(Number);
  if (a < 2000 || a > 2099) return null;   // y no basta con día y mes: Date.UTC convierte el año 26 en 1926
  const local = Date.UTC(a, mes - 1, d, h, mi, se), c = new Date(local);
  if (c.getUTCFullYear() !== a || c.getUTCDate() !== d || c.getUTCMonth() !== mes - 1 || h > 23 || mi > 59 || se > 59) return null;   // 31/02, 25:00...
  // Se prueban los dos desfases y solo vale el que, de vuelta a Madrid, da la misma hora (igual que js/calculos.js):
  //  - en marzo, de 02:00:00 a 02:59:59 no existe y no vale ninguno: se rechaza;
  //  - en octubre la hora repetida vale con los dos: se toma la primera, así un precio nunca parece más nuevo de lo que es.
  const ms = [local - 7200000, local - 3600000].find((t) => horaMadrid(t) === local);
  return ms === undefined ? null : new Date(ms).toISOString();
}

function convertir(e: Record<string, unknown> | null) {
  if (!e || typeof e !== "object" || !/^\d{1,10}$/.test(texto(e["IDEESS"]))) return null;   // una ficha sin identificador se descarta, no tira la importación
  const lat = num(e["Latitud"]), lon = num(e["Longitud (WGS84)"]);
  if (lat === null || lon === null || lat < 27 || lat > 44.5 || lon < -18.5 || lon > 4.6) return null;
  const precios: Record<string, number> = {};
  for (const [id, campo] of Object.entries(CAMPOS)) {
    const p = Math.round((num(e[campo]) || 0) * 1000) / 1000;   // los tres decimales que guarda la base
    if (p > 0.2 && p < (id === "hidrogeno" ? 50 : 9.999)) precios[id] = p;   // el hidrógeno va por kilos: de 10 a 25 €
  }
  const cp = texto(e["C.P."]), venta = texto(e["Tipo Venta"]), margen = texto(e["Margen"]);
  return {
    id: texto(e["IDEESS"]), rotulo: texto(e["Rótulo"]).slice(0, 120), direccion: texto(e["Dirección"]).slice(0, 250),
    localidad: texto(e["Localidad"]), municipio: texto(e["Municipio"]), id_municipio: texto(e["IDMunicipio"]), provincia: texto(e["Provincia"]),
    cp: /^\d{5}$/.test(cp) ? cp : "", lat, lon, horario: texto(e["Horario"]).slice(0, 300),
    tipo_venta: ["P", "R"].includes(venta) ? venta : "",
    margen: ["D", "I", "N"].includes(margen) ? margen : "",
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

type Estacion = NonNullable<ReturnType<typeof convertir>>;
async function descargar(): Promise<{ fecha: string; estaciones: Estacion[]; descartadas: number }> {
  let ultimo = "sin respuesta";
  for (const url of APIS) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "LitroGo/1.1 (importador de precios)" }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) { ultimo = "Ministerio HTTP " + r.status; await r.body?.cancel(); continue; }
      const j = await r.json();
      const lista = Array.isArray(j?.ListaEESSPrecio) ? j.ListaEESSPrecio : [];
      if (j?.ResultadoConsulta !== "OK" || lista.length < MIN_ESTACIONES) { ultimo = `respuesta incompleta (${j?.ResultadoConsulta}, ${lista.length} estaciones)`; continue; }
      const fecha = fechaMinisterio(j.Fecha);
      if (!fecha) { ultimo = "respuesta sin fecha válida"; continue; }
      if (Date.parse(fecha) > Date.now() + 10 * 60000) { ultimo = "fecha en el futuro: " + j.Fecha; continue; }
      if (Date.now() - Date.parse(fecha) > MAX_HORAS * 3600000) { ultimo = "datos antiguos: " + j.Fecha; continue; }
      // sin repetidas: se queda la primera, y lo que se anuncia a la base es exactamente lo que se envía
      const unicas = new Map<string, Estacion>();
      for (const e of lista.map(convertir)) if (e && !unicas.has(e.id)) unicas.set(e.id, e);
      if (unicas.size < MIN_ESTACIONES * 0.9) { ultimo = `respuesta incompleta (${unicas.size} estaciones válidas de ${lista.length})`; continue; }
      return { fecha, estaciones: [...unicas.values()], descartadas: lista.length - unicas.size };
    } catch (err) { ultimo = String((err as Error)?.message || err).slice(0, 200); }
  }
  throw new Error(ultimo);
}

type Alerta = { alerta_id: string; usuario_id: string; rotulo: string; precio: number; precio_objetivo: number };

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const secreto = Deno.env.get("CRON_SECRET");
  if (!secreto || !(await mismoSecreto(req.headers.get("x-litrogo-cron") || "", secreto))) return json({ error: "no autorizado" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, claveSecreta(), {
    auth: { persistSession: false },
    global: { fetch: (u, op) => fetch(u, { ...op, signal: AbortSignal.timeout(125000) }) },   // publicar tiene 120 s; nada se queda esperando para siempre
  });
  const inicio = Date.now();
  const fallo = async (error: string, status: number) => {
    console.error("importar-precios:", error);
    const { error: e } = await db.from("importaciones").insert({ error: error.slice(0, 500) });
    if (e) console.error("no se ha podido apuntar en el registro:", e.message);
    return json({ error }, status);
  };

  // 1. Descargar y validar. Si algo no cuadra, no se toca ningún precio.
  let d;
  try { d = await descargar(); } catch (err) { return fallo((err as Error).message, 502); }
  const { fecha, estaciones, descartadas } = d;

  // 2. Dejar los lotes en la zona de espera y publicarlos todos a la vez. Hasta publicar_importacion()
  //    nadie ve nada nuevo; si falla cualquier paso se descarta y siguen los precios anteriores.
  const lotes = Math.ceil(estaciones.length / LOTE);
  const precios = estaciones.reduce((n, e) => n + Object.keys(e.precios).length, 0);
  const { data: id, error: eInicio } = await db.rpc("iniciar_importacion", { p_fecha: fecha, p_lotes: lotes, p_estaciones: estaciones.length, p_precios: precios });
  if (eInicio) return fallo("inicio: " + eInicio.message, 500);
  const abandonar = async (motivo: string) => { await db.rpc("descartar_importacion", { p_importacion: id }); return fallo(motivo, 500); };
  for (let n = 1; n <= lotes; n++) {
    const lote = { p_importacion: id, p_lote: n, p_datos: estaciones.slice((n - 1) * LOTE, n * LOTE) };
    let { error } = await db.rpc("cargar_lote", lote);
    if (error) ({ error } = await db.rpc("cargar_lote", lote));   // un corte puntual: se intenta una vez más
    if (error) return abandonar(`lote ${n} de ${lotes}: ${error.message}`);
  }
  let { data: publicada, error: ePublicar } = await db.rpc("publicar_importacion", { p_importacion: id });
  if (ePublicar && (!ePublicar.code || /IMPORTACION_DESCONOCIDA/.test(ePublicar.message))) {
    // Sin código no ha contestado la base: se ha perdido la respuesta y puede que SÍ se haya publicado. Si Deno ha
    // repetido la petición por su cuenta, la segunda ya no encuentra la importación: es el mismo caso.
    // descartar_importacion() espera a que termine; después, el registro dice qué ha pasado.
    await db.rpc("descartar_importacion", { p_importacion: id });
    const { data: hecha } = await db.from("importaciones").select("estaciones, precios, cambios, retiradas").eq("fecha_datos", fecha).is("error", null).order("id", { ascending: false }).limit(1);
    if (hecha?.length) { publicada = hecha[0]; ePublicar = null; }
  }
  if (ePublicar) return abandonar("publicación: " + ePublicar.message);

  // 3. Alertas cumplidas: solo se marcan como avisadas si el aviso ha salido de verdad.
  //    Un fallo aquí no invalida los precios, que ya están publicados.
  let avisadas = 0, push = 0, caducadas = 0, fallidas = 0, enOtra = false;
  const vapidPub = Deno.env.get("VAPID_PUBLIC_KEY"), vapidPriv = Deno.env.get("VAPID_PRIVATE_KEY"), contacto = Deno.env.get("VAPID_CONTACTO");
  if (vapidPub && vapidPriv && contacto) {
    webpush.setVapidDetails(contacto, vapidPub, vapidPriv);
    // Si otra ejecución está enviando avisos, los manda ella: antes salían dos veces. El turno caduca a los 10 minutos.
    const { data: turno, error: eTurno } = await db.rpc("tomar_turno", { p_nombre: "avisos", p_segundos: 600 });
    if (eTurno) return fallo("turno de avisos: " + eTurno.message, 500);
    enOtra = !turno;
    const soltar = () => db.rpc("soltar_turno", { p_nombre: "avisos", p_dueno: turno });
    const { error: eRearmar } = turno ? await db.rpc("rearmar_alertas") : { error: null };
    if (eRearmar) console.error("rearmar alertas:", eRearmar.message);   // se rearmarán en la próxima
    const { data: alertas, error } = turno ? await db.rpc("alertas_a_notificar") : { data: [], error: null };
    if (error) { await soltar(); return fallo("alertas: " + error.message, 500); }
    const euros = (n: number) => Number(n).toFixed(3).replace(".", ",");
    const avisar = async (a: Alerta) => {
      const { data: subs } = await db.from("suscripciones_push").select("endpoint, p256dh, auth_clave, creado_en").eq("usuario_id", a.usuario_id);
      let enviada = false;
      for (const s of subs || []) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_clave } }, JSON.stringify({
            titulo: "Bajada de precio", etiqueta: "alerta-" + a.alerta_id, url: "alertas.html",
            texto: `${a.rotulo}: ${euros(a.precio)} €/L (tu objetivo: ${euros(a.precio_objetivo)} €/L)`,
          }), { TTL: 6 * 3600, timeout: 10000 });
          enviada = true; push++;
        } catch (err) {
          const codigo = (err as { statusCode?: number })?.statusCode;
          // 404 y 410: el navegador ya no quiere avisos. La web la vuelve a registrar si sigue activa.
          // Recién hecha, puede que el servicio de avisos todavía no la conozca (pasa con el de Google): se reintenta en la próxima.
          const reciente = Date.now() - Date.parse(s.creado_en) < 10 * 60000;
          if ((codigo === 404 || codigo === 410) && !reciente) { await db.from("suscripciones_push").delete().eq("endpoint", s.endpoint); caducadas++; }
          else { fallidas++; console.error("push:", codigo ?? (err as Error)?.message); }
        }
      }
      if (enviada) {
        const { error: e } = await db.from("alertas").update({ ultimo_aviso_en: new Date().toISOString(), ultimo_precio: a.precio }).eq("id", a.alerta_id);
        if (e) console.error("alerta avisada sin apuntar:", e.message);
        avisadas++;
      }
    };
    const lista = (alertas || []) as Alerta[];
    for (let i = 0; i < lista.length; i += 10) await Promise.all(lista.slice(i, i + 10).map(avisar));   // de diez en diez
    if (turno) await soltar();
  }
  return json({ ok: true, fecha, descartadas, ...publicada, avisadas, push, caducadas, fallidas, ...(enOtra && { avisos: "los está enviando otra ejecución" }), ms: Date.now() - inicio });
});
