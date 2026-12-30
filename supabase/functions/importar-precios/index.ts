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
import http from "node:http";
import https from "node:https";

// Dirección actual del servicio del Ministerio y, de reserva, la antigua.
// MINISTERIO_API solo se usa en las pruebas automáticas.
const APIS = Deno.env.get("MINISTERIO_API") ? [Deno.env.get("MINISTERIO_API")!] : [
  "https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/",
  "https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/",
];
// El Ministerio corta las conexiones de fuera de la Unión Europea (comprobado el 30/12/2026: también las de Londres y Zúrich).
// programar_importacion.sql pide Fráncfort; si aun así se ejecuta en otro sitio, el error lo dice.
const REGIONES_UE = ["eu-central-1", "eu-west-1", "eu-west-3", "eu-north-1"];
const fueraDeLaUE = () => { const r = Deno.env.get("SB_REGION"); return r && !REGIONES_UE.includes(r) ? ` (la función se ha ejecutado en ${r}, y el Ministerio solo admite conexiones desde la Unión Europea: hay que llamarla con "x-region: eu-central-1")` : ""; };
const MIN_ESTACIONES = Number(Deno.env.get("MIN_ESTACIONES") || 8000);   // España tiene más de 11.000
const MAX_MS = Number(Deno.env.get("MAX_MS") || 100000);   // Supabase corta a los 150 s en el plan gratuito: pasado esto no se empiezan más avisos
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
  const fallos: string[] = [];   // los de todas las direcciones: el de la de reserva no tapa el de la principal
  for (const url of APIS) {
    let ultimo = "";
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
    } catch (err) { ultimo = String((err as Error)?.message || err).slice(0, 200) + fueraDeLaUE(); }
    finally { if (ultimo) fallos.push(`${new URL(url).hostname}: ${ultimo}`); }
  }
  throw new Error(fallos.join(" | "));
}

type Alerta = { alerta_id: string; usuario_id: string; rotulo: string; combustible_id: string; precio: number; precio_objetivo: number };
type Suscripcion = { id: string; endpoint: string; p256dh: string; auth_clave: string; creado_en: string };
type Aviso = { titulo: string; etiqueta: string; url: string; texto: string };
// "incierto": la petición salió y no se sabe si llegó. Nunca se trata como un fallo: repetirla podría duplicar el aviso.
type Resultado = "enviado" | "caducado" | "rechazado" | "incierto";
type Respuesta = { data: unknown; error: { message: string } | null };
// Todo lo que toca el exterior viene de fuera, también el reloj: así pruebas/turnos.test.mjs ejecuta este mismo código
// con dos ejecuciones durante más de diez minutos sin esperar de verdad.
type Entorno = {
  rpc: (f: string, args?: Record<string, unknown>) => Promise<Respuesta>;
  suscripciones: (usuario: string) => Promise<{ data: Suscripcion[] | null; error: { message: string } | null }>;
  borrar: (id: string) => Promise<unknown>;
  enviar: (s: Suscripcion, a: Aviso) => Promise<Resultado>;
  ahora: () => number;
  limite: number;                      // a partir de esta hora no se empieza otro lote: sigue la próxima ejecución
  anotar: (...t: unknown[]) => void;
};

const TURNO_S = 60, ESPERA_ENVIO = 10000, AVISOS_POR_LOTE = 10;
const POR_KILO = ["gnc", "gnl", "hidrogeno"];   // el Ministerio da estos precios en €/kg

// Manda los avisos pendientes. Un aviso no sale dos veces aunque coincidan dos ejecuciones, una se quede colgada o se corte:
// se reserva en la base antes de enviarlo, y solo puede reservar quien conserva el turno.
async function enviarAvisos(x: Entorno) {
  const r = { avisadas: 0, push: 0, caducadas: 0, fallidas: 0, inciertas: 0, pendientes: 0, avisos: undefined as string | undefined };
  let caduca = x.ahora() + TURNO_S * 1000;   // se cuenta desde ANTES de pedirlo: nunca se cree tener más turno del que da la base
  const t = await x.rpc("tomar_turno", { p_nombre: "avisos", p_segundos: TURNO_S });
  if (t.error) throw new Error("turno: " + t.error.message);
  if (!t.data) return { ...r, avisos: "los está enviando otra ejecución" };
  const turno = t.data as string;
  const aTiempo = () => x.ahora() < caduca - ESPERA_ENVIO;   // que lo que se empiece acabe con el turno en vigor
  try {
    const rearmar = await x.rpc("rearmar_alertas");
    if (rearmar.error) x.anotar("rearmar alertas:", rearmar.error.message);   // se rearmarán en la próxima
    const l = await x.rpc("alertas_a_notificar");
    if (l.error) throw new Error(l.error.message);
    const lista = (l.data || []) as Alerta[];
    const euros = (a: Alerta, n: number) => Number(n).toFixed(3).replace(".", ",") + (POR_KILO.includes(a.combustible_id) ? " €/kg" : " €/L");

    const avisar = async (a: Alerta) => {
      const cerrar = async (enviado: boolean) => {
        const { error } = await x.rpc("cerrar_aviso", { p_dueno: turno, p_alerta: a.alerta_id, p_enviado: enviado });
        if (error) x.anotar("aviso sin cerrar:", error.message);   // se queda reservado: no se repetirá
      };
      const { data: subs, error } = await x.suscripciones(a.usuario_id);
      if (error) { x.anotar("suscripciones:", error.message); r.fallidas++; return cerrar(false); }
      const aviso = { titulo: "Bajada de precio", etiqueta: "alerta-" + a.alerta_id, url: "alertas.html", texto: `${a.rotulo}: ${euros(a, a.precio)} (tu objetivo: ${euros(a, a.precio_objetivo)})` };
      const res = await Promise.all((subs || []).map(async (s): Promise<Resultado> => {
        if (!aTiempo()) return "rechazado";   // el turno se acaba: ni se intenta
        const como = await x.enviar(s, aviso);
        if (como === "enviado") r.push++;
        else if (como === "incierto") r.inciertas++;
        // 404 y 410: el navegador ya no quiere avisos. La web la vuelve a registrar si sigue activa. Recién hecha, puede
        // que el servicio de avisos todavía no la conozca (pasa con el de Google): se reintenta en la próxima.
        else if (como === "caducado" && x.ahora() - Date.parse(s.creado_en) >= 10 * 60000) { await x.borrar(s.id); r.caducadas++; }
        else r.fallidas++;
        return como;
      }));
      if (res.includes("enviado")) { r.avisadas++; return cerrar(true); }
      if (!res.includes("incierto")) return cerrar(false);   // seguro que no ha salido ninguno: vuelve a quedar pendiente
    };

    let hechas = 0;
    for (; hechas < lista.length; hechas += AVISOS_POR_LOTE) {
      if (x.ahora() >= x.limite) { r.avisos = "se ha acabado el tiempo: el resto, en la próxima ejecución"; break; }
      const lote = lista.slice(hechas, hechas + AVISOS_POR_LOTE), desde = x.ahora();
      // Comprueba que el turno sigue siendo suyo, lo renueva y reserva el lote: todo a la vez, en la base
      const { data, error } = await x.rpc("reservar_avisos", { p_dueno: turno, p_avisos: lote.map((a) => ({ alerta_id: a.alerta_id, precio: a.precio })), p_segundos: TURNO_S });
      if (error) {
        x.anotar("reserva de avisos:", error.message);
        r.avisos = /TURNO_PERDIDO/.test(error.message) ? "turno perdido: se para y sigue otra ejecución" : "no se han podido reservar: se reintentará";
        break;
      }
      caduca = desde + TURNO_S * 1000;
      const mias = new Set(data as string[]);
      await Promise.all(lote.filter((a) => mias.has(a.alerta_id)).map(avisar));
    }
    r.pendientes = Math.max(0, lista.length - hechas);
    return r;
  } finally {
    // también si algo ha fallado. Solo lo suelta quien lo tiene; si no se puede, caduca solo.
    await x.rpc("soltar_turno", { p_nombre: "avisos", p_dueno: turno }).catch(() => {});
  }
}

// Un envío, con un tiempo máximo de verdad: web-push solo mira si la conexión está parada, y una respuesta que
// llega a cuentagotas podía durar para siempre. Al pasar el tiempo se corta la conexión.
function mandarPush(s: Suscripcion, a: Aviso, espera = ESPERA_ENVIO): Promise<Resultado> {
  let d;
  try {
    // "topic": si el móvil está apagado, el servicio de avisos solo guarda el último de cada alerta
    d = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_clave } }, JSON.stringify(a), { TTL: 6 * 3600, topic: a.etiqueta.replace(/[^0-9a-f]/g, "").slice(-32) });
  } catch (err) { console.error("push: suscripción no válida:", (err as Error)?.message); return Promise.resolve("rechazado"); }
  return new Promise((ok) => {
    let conectada = false;
    const fin = (r: Resultado, porque?: unknown) => { clearTimeout(reloj); if (r !== "enviado") console.error("push:", r, porque ?? ""); ok(r); };
    const req = (d.endpoint.startsWith("https:") ? https : http).request(d.endpoint, { method: d.method, headers: d.headers as Record<string, string> }, (res) => {
      const st = res.statusCode || 0; res.resume();
      fin(st >= 200 && st < 300 ? "enviado" : st === 404 || st === 410 ? "caducado" : "rechazado", st);
    });
    const reloj = setTimeout(() => { fin("incierto", `sin respuesta en ${espera} ms`); req.destroy(); }, espera);
    req.on("socket", (c) => { c.on("connect", () => (conectada = true)); });
    // sin llegar a conectar es seguro que no ha salido; con la conexión hecha, no se sabe
    req.on("error", (e: Error & { code?: string }) => fin(!conectada && /REFUSED|NOTFOUND|EAI_AGAIN|UNREACH/.test(e.code || "") ? "rechazado" : "incierto", e.code || e.message));
    req.end(d.body);
  });
}

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const secreto = Deno.env.get("CRON_SECRET");
  if (!secreto || !(await mismoSecreto(req.headers.get("x-litrogo-cron") || "", secreto))) return json({ error: "no autorizado" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, claveSecreta(), {
    auth: { persistSession: false },
    global: { fetch: (u, op) => fetch(u, { ...op, signal: AbortSignal.timeout(125000) }) },   // publicar tiene 120 s; nada se queda esperando para siempre
  });
  const inicio = Date.now();
  // programar_importacion.sql pregunta así si su secreto es el mismo que CRON_SECRET, antes de programar nada. No importa precios.
  if ((await req.json().catch(() => null))?.comprobar === true) {
    const { error } = await db.from("importaciones").select("id").limit(1);
    return json({ comprobacion: "litrogo", base: !error, ...(error && { error: error.message }) }, error ? 500 : 200);
  }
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
  const { data: previas, error: ePrevias } = await db.from("importaciones").select("id").order("id", { ascending: false }).limit(1);   // para no confundir esta publicación con una anterior de la misma fecha
  if (ePrevias) return abandonar("registro: " + ePrevias.message);
  let { data: publicada, error: ePublicar } = await db.rpc("publicar_importacion", { p_importacion: id });
  if (ePublicar && (!ePublicar.code || /IMPORTACION_DESCONOCIDA/.test(ePublicar.message))) {
    // Sin código no ha contestado la base: se ha perdido la respuesta y puede que SÍ se haya publicado. Si Deno ha
    // repetido la petición por su cuenta, la segunda ya no encuentra la importación: es el mismo caso.
    // descartar_importacion() espera a que termine; después, el registro dice qué ha pasado.
    await db.rpc("descartar_importacion", { p_importacion: id });
    const { data: hecha } = await db.from("importaciones").select("estaciones, precios, cambios, retiradas").eq("fecha_datos", fecha).gt("id", previas?.[0]?.id ?? 0).is("error", null).order("id", { ascending: false }).limit(1);
    if (hecha?.length) { publicada = hecha[0]; ePublicar = null; }
  }
  if (ePublicar) return abandonar("publicación: " + ePublicar.message);

  // 3. Alertas cumplidas. Un fallo aquí no invalida los precios, que ya están publicados.
  let avisos = {};
  const vapidPub = Deno.env.get("VAPID_PUBLIC_KEY"), vapidPriv = Deno.env.get("VAPID_PRIVATE_KEY"), contacto = Deno.env.get("VAPID_CONTACTO");
  if (vapidPub && vapidPriv && contacto) {
    try {
      webpush.setVapidDetails(contacto, vapidPub, vapidPriv);
      avisos = await enviarAvisos({
        rpc: async (f, args) => await db.rpc(f, args),
        suscripciones: async (u) => await db.from("suscripciones_push").select("id, endpoint, p256dh, auth_clave, creado_en").eq("usuario_id", u),
        borrar: async (n) => { await db.from("suscripciones_push").delete().eq("id", n); },   // por id: si la misma se ha vuelto a registrar entre medias, no se toca
        enviar: mandarPush, ahora: Date.now, limite: inicio + MAX_MS, anotar: console.error,
      });
    } catch (err) { return fallo("alertas: " + (err as Error).message, 500); }
  }
  return json({ ok: true, fecha, descartadas, ...publicada, avisadas: 0, push: 0, caducadas: 0, fallidas: 0, ...avisos, ms: Date.now() - inicio });
});
