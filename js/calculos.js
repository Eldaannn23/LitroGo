/* ==========================================================
   LitroGo - cálculos sin interfaz ni red
   Todo lo de aquí son funciones puras: se prueban en
   pruebas/unitarias.test.mjs y las usan todas las páginas.
   ========================================================== */
(() => {
  /* ---------- Combustibles que publica el Ministerio ---------- */
  const COMBUSTIBLES = [
    { id: "g95", nombre: "Gasolina 95", campo: "Precio Gasolina 95 E5", idProducto: 1 },
    { id: "g98", nombre: "Gasolina 98", campo: "Precio Gasolina 98 E5", idProducto: 3 },
    { id: "diesel", nombre: "Diésel", campo: "Precio Gasoleo A", idProducto: 4 },
    { id: "dieselp", nombre: "Diésel Premium", campo: "Precio Gasoleo Premium", idProducto: 5 },
    { id: "diesel_renovable", nombre: "Diésel renovable", campo: "Precio Diésel Renovable", idProducto: 27 },
    { id: "glp", nombre: "GLP", campo: "Precio Gases licuados del petróleo", idProducto: 17 },
  ];

  /* Número del Ministerio ("1,459"), entero o nada: "1,5abc" o "1.450,5" no se aprovechan a medias.
     Estas reglas y las de la fecha son las mismas que en supabase/functions/importar-precios (se comparan en pruebas/auditoria.test.mjs). */
  const num = (s) => { const t = String(s ?? "").trim(); return /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null; };
  const texto = (s) => String(s ?? "").trim();
  const titulo = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s,.(/-])([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase());

  /** Convierte una estación del Ministerio. Devuelve null si no tiene una posición válida en España. */
  function normalizar(e) {
    if (!e || typeof e !== "object") return null;
    const lat = num(e.Latitud), lon = num(e["Longitud (WGS84)"]);
    if (!/^\d{1,10}$/.test(texto(e.IDEESS)) || lat === null || lon === null || lat < 27 || lat > 44.5 || lon < -18.5 || lon > 4.6) return null;
    const precios = {};
    COMBUSTIBLES.forEach((c) => { const v = Math.round((num(e[c.campo]) || 0) * 1000) / 1000; if (v > 0.2 && v < 9.999) precios[c.id] = v; });
    return {
      id: texto(e.IDEESS), rotulo: texto(e["Rótulo"]) || "Sin marca", direccion: titulo(e["Dirección"]),
      localidad: titulo(e.Localidad), municipio: titulo(e.Municipio), idMunicipio: e.IDMunicipio, idProvincia: e.IDProvincia,
      provincia: titulo(e.Provincia), cp: e["C.P."], horario: texto(e.Horario), tipoVenta: e["Tipo Venta"] || "", margen: e.Margen || "",
      lat, lon, precios,
    };
  }

  /** Convierte y valida una respuesta. Lanza un error si está incompleta: es mejor no enseñar nada que datos a medias. */
  function leerListado(j, minimo = 1, ahora = Date.now()) {
    const lista = j && j.ListaEESSPrecio;
    if (!Array.isArray(lista) || (j.ResultadoConsulta && j.ResultadoConsulta !== "OK")) throw new Error("Respuesta incompleta del Ministerio");
    const vistas = new Map();
    lista.forEach((x) => { const e = normalizar(x); if (e && !vistas.has(e.id)) vistas.set(e.id, e); });
    if (vistas.size < minimo) throw new Error(`Respuesta incompleta del Ministerio (${vistas.size} estaciones)`);
    const instante = instanteMinisterio(j.Fecha);
    if (!instante) throw new Error("Respuesta del Ministerio sin fecha válida");
    if (instante > ahora + 10 * 60000) throw new Error("Respuesta del Ministerio con fecha futura: " + j.Fecha); // diez minutos por si el reloj va atrasado
    return { fecha: j.Fecha, instante, estaciones: [...vistas.values()] };
  }

  /* Hora de pared de una zona, como si fuera UTC (Intl conoce los cambios de hora) */
  const relojes = new Map();
  function horaEn(zona, ms) {
    if (!relojes.has(zona)) relojes.set(zona, new Intl.DateTimeFormat("en-GB", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    const p = Object.fromEntries(relojes.get(zona).formatToParts(ms).map((x) => [x.type, +x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  /** "29/12/2026 20:57:34" (hora de Madrid) → milisegundos, o null si no se entiende o no existe.
      Tiene que venir entera, con segundos, y el año entre 2000 y 2099 (Date.UTC convierte el 26 en 1926).
      En marzo, de 02:00:00 a 02:59:59 no existe: el reloj salta a las 3. Se rechaza, no se interpreta como otra.
      En la hora que se repite en octubre se toma la primera: un precio nunca parece más nuevo de lo que es. */
  function instanteMinisterio(txt) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(String(txt ?? "").trim());
    if (!m) return null;
    const [d, mes, a, h, mi, s] = m.slice(1).map(Number);
    if (a < 2000 || a > 2099) return null;
    const local = Date.UTC(a, mes - 1, d, h, mi, s), c = new Date(local);
    if (c.getUTCFullYear() !== a || c.getUTCDate() !== d || c.getUTCMonth() !== mes - 1 || h > 23 || mi > 59 || s > 59) return null;
    // Se prueban los dos desfases y solo vale el que, de vuelta a Madrid, da la misma hora
    return [local - 7200000, local - 3600000].find((ms) => horaEn("Europe/Madrid", ms) === local) ?? null;
  }

  /** Antigüedad de los datos: "actual" (hasta 3 h), "retrasado" (hasta 24 h) o "antiguo". */
  function antiguedad(instante, ahora = Date.now()) {
    const horas = (ahora - instante) / 3600000;
    return { horas, estado: horas <= 3 ? "actual" : horas <= 24 ? "retrasado" : "antiguo" };
  }

  /** Día local en formato aaaa-mm-dd (toISOString daría el día anterior de madrugada). */
  const claveDia = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  /* ---------- Geografía ---------- */
  function distanciaKm(a, b, c, d) {
    const R = 6371, rad = Math.PI / 180;
    const x = Math.sin(((c - a) * rad) / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(((d - b) * rad) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }

  /* Recuadro que ocupan las gasolineras de cada provincia (calculado con el listado oficial del
     29/12/2026): [código, latitud mínima, máxima, longitud mínima, máxima]. Sirve para descargar
     solo las provincias que toca el círculo de búsqueda, en vez de los 12 MB de toda España. */
  const PROVINCIAS = [
    ["01", 42.49, 43.15, -3.12, -2.31], ["02", 38.15, 39.37, -2.75, -0.94], ["03", 37.86, 38.86, -1.05, 0.19], ["04", 36.71, 37.86, -3.00, -1.66],
    ["05", 40.14, 41.13, -5.52, -4.33], ["06", 38.03, 39.36, -7.17, -4.95], ["07", 38.71, 40.01, 1.30, 4.27], ["08", 41.20, 42.25, 1.40, 2.76],
    ["09", 41.57, 43.17, -4.25, -2.70], ["10", 39.13, 40.33, -7.30, -5.20], ["11", 36.02, 36.93, -6.43, -5.16], ["12", 39.74, 40.66, -0.70, 0.48],
    ["13", 38.43, 39.46, -4.97, -2.69], ["14", 37.23, 38.57, -5.44, -4.10], ["15", 42.55, 43.73, -9.27, -7.85], ["16", 39.33, 40.36, -3.08, -1.27],
    ["17", 41.68, 42.46, 1.92, 3.28], ["18", 36.70, 37.98, -4.28, -2.33], ["19", 40.30, 41.21, -3.45, -1.68], ["20", 42.95, 43.36, -2.54, -1.75],
    ["21", 37.02, 38.14, -7.41, -6.22], ["22", 41.41, 42.77, -0.79, 0.56], ["23", 37.41, 38.41, -4.26, -2.56], ["24", 42.08, 43.01, -6.92, -4.98],
    ["25", 41.37, 42.83, 0.39, 1.85], ["26", 41.98, 42.58, -3.01, -1.73], ["27", 42.47, 43.69, -7.93, -7.02], ["28", 40.02, 41.13, -4.48, -3.11],
    ["29", 36.33, 37.27, -5.34, -3.88], ["30", 37.39, 38.62, -1.97, -0.71], ["31", 41.93, 43.31, -2.40, -0.94], ["32", 41.83, 42.51, -8.25, -6.98],
    ["33", 43.04, 43.61, -7.15, -4.56], ["34", 41.79, 42.89, -4.97, -4.08], ["35", 27.75, 29.15, -15.80, -13.46], ["36", 41.91, 42.79, -8.88, -7.94],
    ["37", 40.34, 41.24, -6.82, -5.20], ["38", 27.71, 28.83, -18.01, -16.21], ["39", 42.81, 43.49, -4.61, -3.15], ["40", 40.71, 41.44, -4.70, -3.38],
    ["41", 36.85, 38.09, -6.32, -4.68], ["42", 41.17, 42.03, -3.19, -1.93], ["43", 40.53, 41.54, 0.28, 1.62], ["44", 40.06, 41.22, -1.65, 0.21],
    ["45", 39.38, 40.24, -5.33, -2.99], ["46", 38.74, 40.13, -1.44, -0.07], ["47", 41.18, 42.16, -5.33, -4.11], ["48", 42.99, 43.42, -3.36, -2.50],
    ["49", 41.17, 42.09, -6.84, -5.30], ["50", 41.12, 42.49, -2.12, 0.33], ["51", 35.88, 35.89, -5.34, -5.30], ["52", 35.27, 35.30, -2.95, -2.93]
  ];
  function provinciasEn(lat, lon, radioKm) {
    const dLat = radioKm / 111 + 0.05, dLon = radioKm / (111 * Math.cos((lat * Math.PI) / 180)) + 0.05;
    return PROVINCIAS.filter(([, a, b, c, d]) => lat >= a - dLat && lat <= b + dLat && lon >= c - dLon && lon <= d + dLon).map((p) => p[0]);
  }

  /* ---------- Coste y ahorro ---------- */
  /** Lo que cuesta de verdad repostar: los litros más el combustible de ir y volver. */
  function costeReal({ precio, litros, kmIda = 0, consumo = 0 }) {
    const desvio = ((2 * Math.max(0, kmIda) * consumo) / 100) * precio;
    return { combustible: precio * litros, desvio, total: precio * litros + desvio };
  }
  /** Calculadora: gasolinera habitual frente a otra más barata a "desvio" km (ida y vuelta). */
  function ahorro({ habitual, barata, litros, veces, desvio, consumo }) {
    const costeDesvio = ((desvio * consumo) / 100) * barata;
    const porRepostaje = (habitual - barata) * litros - costeDesvio;
    const deposito = barata * litros;
    return {
      porRepostaje, mes: porRepostaje * veces, anual: porRepostaje * veces * 12, desvioMes: costeDesvio * veces,
      gastoHabitual: habitual * litros * veces, gastoBarata: (deposito + costeDesvio) * veces,
      depositos: deposito > 0 ? (porRepostaje * veces * 12) / deposito : 0,
      // precio máximo de la otra gasolinera a partir del cual ya no compensa el desvío
      equilibrio: litros > 0 ? (habitual * litros) / (litros + (desvio * consumo) / 100) : 0,
    };
  }

  /* ---------- Horarios ----------
     "L-V: 07:00-22:00; S: 08:00-14:00 y 16:00-20:00", "L-D: 24H"...
     Devuelve true, false o null si el horario no se puede interpretar con seguridad.
     "zona" es la de la gasolinera: en Canarias es una hora menos, mire quien mire. */
  const zonaDe = (lat) => (lat < 30 ? "Atlantic/Canary" : "Europe/Madrid");
  const DIAS = ["L", "M", "X", "J", "V", "S", "D"];
  function abierta(horario, ahora = Date.now(), zona = "Europe/Madrid") {
    const h = String(horario || "").trim().toUpperCase();
    if (!h || /^L:/.test(h) && !h.includes(";")) return null; // "L: ..." a secas suele ser un horario mal rellenado
    const tramos = [];
    for (const parte of h.split(";")) {
      const m = /^\s*([LMXJVSD])(?:-([LMXJVSD]))?\s*:\s*(.+)$/.exec(parte);
      if (!m) return null;
      const i = DIAS.indexOf(m[1]), f = m[2] ? DIAS.indexOf(m[2]) : i;
      const horas = [];
      if (/24H/.test(m[3])) horas.push([0, 1440]);
      else for (const r of m[3].split(/\s+Y\s+/)) {
        const t = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(r.trim());
        if (!t) return null;
        const a = +t[1] * 60 + +t[2]; let b = +t[3] * 60 + +t[4];
        if (b <= a) b += 1440; // cierra pasada la medianoche
        horas.push([a, b]);
      }
      for (let d = i; ; d = (d + 1) % 7) { tramos.push([d, horas]); if (d === f) break; }
    }
    const alli = new Date(horaEn(zona, +ahora)), hoy = (alli.getUTCDay() + 6) % 7, min = alli.getUTCHours() * 60 + alli.getUTCMinutes();
    return tramos.some(([d, horas]) => horas.some(([a, b]) => (d === hoy && min >= a && min < b) || (d === (hoy + 6) % 7 && min + 1440 < b)));
  }

  /* ---------- Tendencia ----------
     Recta de mínimos cuadrados sobre los precios diarios oficiales. Es orientativa: solo se
     da una horquilla a 3 días cuando la recta explica bien los datos (R² ≥ 0,5). */
  function tendencia(serie) {
    const p = serie.filter((x) => x.precio > 0).map((x) => ({ t: +x.fecha / 86400000, y: x.precio })).sort((a, b) => a.t - b.t);
    const n = p.length;
    if (n < 7 || p[n - 1].t - p[0].t < 6) return null;
    const mt = p.reduce((s, q) => s + q.t, 0) / n, my = p.reduce((s, q) => s + q.y, 0) / n;
    const sxx = p.reduce((s, q) => s + (q.t - mt) ** 2, 0), sxy = p.reduce((s, q) => s + (q.t - mt) * (q.y - my), 0), syy = p.reduce((s, q) => s + (q.y - my) ** 2, 0);
    const porDia = sxy / sxx, resto = Math.max(0, syy - porDia * sxy);
    const r2 = syy > 1e-9 ? 1 - resto / syy : 0;
    const cambio = porDia * (p[n - 1].t - p[0].t);
    const sentido = Math.abs(cambio) < 0.005 || r2 < 0.3 ? "estable" : porDia > 0 ? "sube" : "baja";
    let en3dias = null;
    if (sentido !== "estable" && r2 >= 0.5) {
      const t = p[n - 1].t + 3, y = my + porDia * (t - mt);
      const e = 2 * Math.sqrt((resto / (n - 2)) * (1 + 1 / n + (t - mt) ** 2 / sxx)) + 0.002;
      en3dias = { min: y - e, max: y + e };
    }
    return { porDia, r2, cambio, sentido, en3dias, n, desde: p[0].t * 86400000, hasta: p[n - 1].t * 86400000 };
  }

  /* ---------- Alertas ----------
     Se avisa al alcanzar el objetivo; después, solo si baja más o si pasa una semana.
     Si el precio vuelve a subir por encima del objetivo, la alerta se rearma. */
  function debeAvisar(a, precio, ahora = Date.now()) {
    if (!(precio > 0) || precio > a.objetivo + 1e-9) return false;
    if (!a.avisadaEn || !a.avisadoPrecio) return true;
    return precio < a.avisadoPrecio - 0.0005 || ahora - a.avisadaEn > 7 * 86400000;
  }

  /* ---------- Marcas ---------- */
  const mediana = (l) => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  function porMarca(estaciones, comb, minimo = 1) {
    const m = new Map();
    estaciones.forEach((e) => { const p = e.precios[comb]; if (!p) return; const k = e.rotulo.toUpperCase(); (m.get(k) || m.set(k, { rotulo: e.rotulo, precios: [] }).get(k)).precios.push(p); });
    return [...m.values()].filter((x) => x.precios.length >= minimo)
      .map((x) => ({ rotulo: x.rotulo, n: x.precios.length, media: x.precios.reduce((s, p) => s + p, 0) / x.precios.length, mediana: mediana(x.precios), min: Math.min(...x.precios) }))
      .sort((a, b) => a.media - b.media);
  }

  /* ---------- Repostajes ---------- */
  /** Consumo real en L/100 km entre depósitos llenos, contando los repostajes parciales de en medio. */
  function consumoReal(repostajes) {
    const r = [...repostajes].sort((a, b) => a.fecha - b.fecha);
    const llenos = r.filter((x) => x.lleno && x.km > 0);
    if (llenos.length < 2) return null;
    const a = llenos[0], b = llenos[llenos.length - 1], km = b.km - a.km;
    if (km <= 0) return null;
    return (r.filter((x) => x.fecha > a.fecha && x.fecha <= b.fecha).reduce((s, x) => s + x.litros, 0) / km) * 100;
  }
  function resumenRepostajes(repostajes) {
    const suma = (f) => repostajes.reduce((s, r) => s + f(r), 0);
    const conMedia = repostajes.filter((r) => r.mediaZona > 0);
    const litros = suma((r) => r.litros), gasto = suma((r) => r.importe);
    const meses = new Map();
    repostajes.forEach((r) => { const k = claveDia(new Date(r.fecha)).slice(0, 7), m = meses.get(k) || { mes: k, gasto: 0, litros: 0, ahorro: 0, n: 0 };
      m.gasto += r.importe; m.litros += r.litros; m.n++; if (r.mediaZona > 0) m.ahorro += r.mediaZona * r.litros - r.importe; meses.set(k, m); });
    return { n: repostajes.length, litros, gasto, precioMedio: litros ? gasto / litros : null, conMedia: conMedia.length,
      ahorro: conMedia.reduce((s, r) => s + r.mediaZona * r.litros - r.importe, 0), meses: [...meses.values()].sort((a, b) => (a.mes < b.mes ? 1 : -1)) };
  }

  /* ---------- Oportunidades ----------
     Entre las estaciones dadas (con .km), la de menor coste real y lo que se ahorra
     frente a repostar al precio medio de la zona sin desviarse. */
  function oportunidad(estaciones, comb, { litros, consumo }) {
    const l = estaciones.filter((e) => e.precios[comb]);
    if (l.length < 3) return null;
    const media = l.reduce((s, e) => s + e.precios[comb], 0) / l.length;
    const mejor = l.map((e) => ({ e, coste: costeReal({ precio: e.precios[comb], litros, kmIda: e.km, consumo }).total })).sort((a, b) => a.coste - b.coste)[0];
    return { estacion: mejor.e, precio: mejor.e.precios[comb], media, n: l.length, ahorro: media * litros - mejor.coste };
  }

  globalThis.LitroCalc = {
    COMBUSTIBLES, num, titulo, normalizar, leerListado, instanteMinisterio, antiguedad, claveDia, distanciaKm, provinciasEn, PROVINCIAS,
    costeReal, ahorro, abierta, zonaDe, horaEn, tendencia, debeAvisar, mediana, porMarca, consumoReal, resumenRepostajes, oportunidad,
  };
})();
