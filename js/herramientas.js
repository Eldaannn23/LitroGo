/* ==========================================================
   LitroGo - apartados: inicio, comparador, ahorro, estadísticas, favoritos, alertas, cuenta y opiniones
   ========================================================== */
(() => {
  const { icono, esc, fmtPrecio, fmtEuros, fmtKm } = GR;
  const $ = (s) => document.querySelector(s);
  const { opcionesComb, opcionesEstaciones, estacionesConocidas } = GR;
  const combPref = GR.leer("combustible", "g95");
  const calc = GR.calc;
  /** Precios de unas gasolineras concretas: Map(id → estación). Descarga solo sus provincias. */
  async function precioDe(lista) {
    const d = await GR.datosPara(lista.filter((e) => e?.lat != null).map((e) => ({ lat: e.lat, lon: e.lon, radio: 1 })));
    const ids = new Set(lista.map((e) => e.id));
    return { d, mapa: new Map(d.estaciones.filter((e) => ids.has(e.id)).map((e) => [e.id, e])) };
  }
  const descargarJSON = (nombre, contenido) => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(contenido, null, 2)], { type: "application/json" }));
    a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  /* ======================= CALCULADORA =======================
     La otra gasolinera se rellena sola con la que menos cuesta DE VERDAD cerca de la persona:
     litros más combustible de ir y volver, no solo el precio del cartel. */
  let origenCalc = null, turnoCalc = 0;
  function initCalculadora() {
    $("#c-comb").innerHTML = opcionesComb(combPref);
    const ids = ["c-habitual", "c-barata", "c-litros", "c-veces", "c-desvio", "c-consumo"];
    ids.forEach((id) => $("#" + id).addEventListener("input", calcularAhorro));
    $("#c-habitual").addEventListener("input", () => GR.guardar("calcHabitualManual", true));
    $("#c-comb").addEventListener("change", () => buscarBarataCerca(false));
    $("#c-cargar").innerHTML = `${icono("mira")}Actualizar con mi ubicación`;
    $("#c-cargar").addEventListener("click", () => buscarBarataCerca(true));
    const guard = GR.leer("calc", null);
    const pf = GR.perfil.leer();
    if (guard) ids.forEach((id) => { if (guard[id] != null) $("#" + id).value = guard[id]; });
    // el consumo y el depósito salen siempre del vehículo de Mi cuenta
    $("#c-consumo").value = pf.consumo; $("#c-litros").value = pf.deposito;
    $("#c-vehiculo").textContent = `Vehículo: ${pf.vehiculo}, ${String(pf.consumo).replace(".", ",")} L/100 km y depósito de ${pf.deposito} L (cámbialo en Mi cuenta).`;
    calcularAhorro();
    buscarBarataCerca(false);
  }

  async function buscarBarataCerca(pulsado) {
    const turno = ++turnoCalc, info = $("#c-barata-info");
    const cargando = (t) => { info.innerHTML = `<div class="bc-cargando"><span class="spinner peq"></span>${t}</div>`; };
    if (pulsado || !origenCalc) {
      let o = null;
      const pref = GR.leer("prefUbicacion", null);
      if (pulsado || pref !== "no") {
        cargando("Buscando tu ubicación...");
        try {
          const p = await GR.pedirUbicacion({ forzar: pulsado });
          o = { ...p, nombre: "Tu ubicación" };
          if (pulsado) GR.guardar("prefUbicacion", "si");
        } catch (err) { if (pulsado) GR.toast("No se pudo obtener tu ubicación", err.message || "", "alerta", 9000); }
      }
      if (turno !== turnoCalc) return;
      o = o || GR.leer("ultimoOrigen", null);
      if (!o) { info.innerHTML = `<p class="bc-vacio">Pulsa "Actualizar con mi ubicación" para poner aquí la gasolinera más barata que tengas cerca.</p>`; return; }
      origenCalc = o;
    }
    const o = origenCalc, comb = $("#c-comb").value, nomComb = GR.combustible(comb).nombre;
    cargando(`Buscando la ${nomComb} que más te conviene cerca de ti...`);
    const radio = Math.max(5, GR.leer("radio", 10));
    let d;
    try { d = await GR.datosZona(o.lat, o.lon, Math.max(25, radio)); }
    catch { if (turno === turnoCalc) info.innerHTML = '<p class="bc-vacio">No se pudieron descargar los precios oficiales. Inténtalo de nuevo en unos minutos.</p>'; return; }
    if (turno !== turnoCalc) return;
    const litros = parseFloat($("#c-litros").value) || 50, consumo = parseFloat($("#c-consumo").value) || 0;
    const total = (x, km) => calc.costeReal({ precio: x.p, litros, kmIda: km, consumo }).total;
    const todas = d.estaciones.filter((e) => e.precios[comb] && e.tipoVenta !== "R").map((e) => ({ e, p: e.precios[comb], k: GR.distanciaKm(o.lat, o.lon, e.lat, e.lon) }));
    let cerca = todas.filter((x) => x.k <= radio), radioUsado = radio;
    if (cerca.length < 3) { cerca = todas.sort((a, b) => a.k - b.k).slice(0, 10); radioUsado = cerca.length ? Math.ceil(cerca[cerca.length - 1].k) : radio; }
    if (!cerca.length) { info.innerHTML = `<p class="bc-vacio">No hay gasolineras con ${esc(nomComb)} cerca de ti.</p>`; return; }
    // sin ruta todavía, la carretera se estima un 30 % más larga que la línea recta
    const candidatas = cerca.sort((a, b) => total(a, a.k * 1.3) - total(b, b.k * 1.3)).slice(0, 15);
    let min = candidatas[0];
    const media = cerca.reduce((s, x) => s + x.p, 0) / cerca.length, masBarata = Math.min(...cerca.map((x) => x.p));
    if (!GR.leer("calcHabitualManual", false)) $("#c-habitual").value = media.toFixed(3);
    let km = min.k, minutos = null;
    const pintar = () => {
      const e = min.e;
      info.innerHTML = `<div class="bc-tarjeta">
        ${GR.logoHTML(e.rotulo, "grande")}
        <div class="bc-info"><span class="bc-etq">${min.p <= masBarata ? "La más barata y la que más te conviene" : "La que más te conviene, contando el viaje"}</span><b>${esc(e.rotulo)}</b><small>${esc(e.direccion)}, ${esc(e.municipio)}</small>
          <span class="bc-dist">${icono("ruta")}${fmtKm(km)}${minutos != null ? ` · ${Math.max(1, Math.round(minutos))} min` : " en línea recta"}</span></div>
        <div class="bc-precio"><strong>${fmtPrecio(min.p)}</strong><small>€/L</small><a href="${GR.urlMaps(e, o)}" target="_blank" rel="noopener">Cómo llegar</a></div>
      </div>`;
      const desde = o.nombre === "Tu ubicación" ? (o.porIP ? "tu ubicación aproximada" : "tu ubicación") : (o.direccionReal || o.nombre || "tu última búsqueda").split(",")[0];
      $("#c-origen").textContent = `Entre ${cerca.length} gasolineras con ${nomComb} a menos de ${radioUsado} km de ${desde}. ${GR.leer("calcHabitualManual", false) ? "" : "Como gasolinera habitual se usa el precio medio de la zona: cámbialo por el de la tuya. "}El desvío es la ida y vuelta hasta ella.`;
    };
    const aplicar = () => { $("#c-barata").value = min.p.toFixed(3); $("#c-desvio").value = Math.round(km * (minutos == null ? 1.3 : 1) * 2 * 10) / 10; /* sin ruta, la carretera se estima un 30 % más larga */ pintar(); calcularAhorro(); };
    aplicar();
    try {
      const rutas = await GR.distanciasCarretera(o, candidatas.map((x) => x.e));
      if (turno !== turnoCalc) return;
      const con = candidatas.map((x, i) => ({ x, r: rutas[i] })).filter((y) => y.r);
      if (!con.length) return;
      const mejor = con.reduce((a, b) => (total(b.x, b.r.km) < total(a.x, a.r.km) ? b : a));
      min = mejor.x; km = mejor.r.km; minutos = mejor.r.min; aplicar();
    } catch {}
  }
  function calcularAhorro() {
    const v = (id) => parseFloat($("#" + id).value) || 0;
    const hab = v("c-habitual"), bar = v("c-barata"), litros = v("c-litros"), veces = v("c-veces"), desvio = v("c-desvio"), consumo = v("c-consumo");
    GR.guardar("calc", Object.fromEntries(["c-habitual", "c-barata", "c-litros", "c-veces", "c-desvio", "c-consumo"].map((id) => [id, $("#" + id).value])));
    const a = calc.ahorro({ habitual: hab, barata: bar, litros, veces, desvio, consumo });
    $("#r-anual").textContent = fmtEuros(a.anual);
    $("#r-mes").textContent = fmtEuros(a.mes);
    $("#r-rep").textContent = fmtEuros(a.porRepostaje);
    $("#r-desvio").textContent = fmtEuros(a.desvioMes);
    const frase = $("#r-frase"), dep = Math.floor(a.depositos * 10) / 10;
    if (!(hab > 0 && bar > 0 && litros > 0 && veces > 0)) frase.textContent = "Introduce tus datos para calcularlo.";
    else if (a.anual > 0.005) frase.textContent = (dep >= 1 ? `Equivale a unos ${String(dep).replace(".", ",")} depósitos gratis al año. ` : "") + `Te compensa mientras la otra esté por debajo de ${fmtPrecio(a.equilibrio)} €/L.`;
    else if (hab <= bar) frase.textContent = "Tu gasolinera habitual ya es igual o más barata. No compensa cambiar.";
    else frase.textContent = `El viaje cuesta más de lo que ahorras. Compensaría con un precio por debajo de ${fmtPrecio(a.equilibrio)} €/L.`;
    const max = Math.max(a.gastoHabitual, a.gastoBarata, 1);
    $("#b-hab").style.width = (a.gastoHabitual / max) * 100 + "%"; $("#b-hab-v").textContent = fmtEuros(a.gastoHabitual, 0);
    $("#b-bar").style.width = (a.gastoBarata / max) * 100 + "%"; $("#b-bar-v").textContent = fmtEuros(a.gastoBarata, 0);
  }

  /* ======================= FAVORITOS ======================= */
  let turnoFav = 0;
  async function pintarFavoritos() {
    const turno = ++turnoFav, cont = $("#lista-favoritos");
    const favs = GR.favoritos.todos();
    if (!favs.length) {
      cont.innerHTML = `<div class="vacio"><div class="icono-grande">${icono("estrella")}</div><h3>Aún no tienes favoritas</h3><p>En el buscador, pulsa "Favorita" en cualquier gasolinera para tenerla siempre a mano aquí.</p></div>`;
      return;
    }
    let actuales = null;
    try { actuales = (await precioDe(favs)).mapa; } catch {}
    if (turno !== turnoFav) return; // mientras tanto se ha quitado una o han llegado otras de la cuenta
    const cuando = (f) => new Date(f.añadido || Date.now()).toLocaleDateString("es-ES", { day: "numeric", month: "long" });
    const origen = GR.leer("ultimoOrigen", null);
    cont.innerHTML = favs.map((f) => {
      const viva = actuales?.get(f.id), e = viva || f;
      const nota = GR.opiniones.media(f.id);
      const pills = GR.COMBUSTIBLES.filter((c) => (viva || !actuales) && e.precios?.[c.id]).map((c) => {
        const antes = viva && f.precios?.[c.id], ahora = e.precios[c.id];
        const clase = antes && ahora < antes - 0.0005 ? "ok" : antes && ahora > antes + 0.0005 ? "warn" : "";
        return `<span class="pill ${clase}">${c.nombre} <b>${fmtPrecio(ahora)}</b></span>`;
      }).join("");
      const dist = origen ? " · a " + fmtKm(GR.distanciaKm(origen.lat, origen.lon, f.lat, f.lon)) + " en línea recta de tu última búsqueda" : "";
      return `<div class="item">
        ${GR.logoHTML(f.rotulo, "grande")}
        <div><h3>${esc(f.rotulo)} ${nota ? GR.estrellasHTML(nota) : ""}</h3><p>${esc(f.direccion)}, ${esc(f.municipio)}${dist}</p><div class="precios">${pills || `<span class="pill warn">${actuales ? "Ya no aparece en el listado oficial: puede haber cerrado" : "Sin precios disponibles"}</span>`}</div>
          ${!actuales && pills ? `<p class="nota-precio">Sin conexión con el Ministerio: son los precios del ${cuando(f)}, cuando la guardaste.</p>` : ""}</div>
        <div class="der">
          <a class="btn btn-maps btn-peq" href="${GR.urlMaps(f)}" target="_blank" rel="noopener">${icono("ruta")}Cómo llegar</a>
          <a class="btn btn-sec btn-peq" href="estadisticas.html" data-hist="${esc(f.id)}">${icono("grafica")}Historial</a>
          <button class="btn btn-fantasma btn-peq" data-quitar="${esc(f.id)}" aria-label="Quitar de favoritos">${icono("papelera")}</button>
        </div></div>`;
    }).join("") + `<p class="ayuda">En verde, los precios que han bajado desde que guardaste la gasolinera; en ámbar, los que han subido.</p>`;
  }
  function initFavoritos() {
    $("#lista-favoritos").addEventListener("click", (ev) => {
      const q = ev.target.closest("[data-quitar]");
      if (q) { GR.favoritos.quitar(q.dataset.quitar); GR.toast("Quitada de favoritos", "", ""); pintarFavoritos(); return; }
      const h = ev.target.closest("[data-hist]");
      if (h) GR.guardar("histSel", h.dataset.hist);
    });
    pintarFavoritos();
    ["datosactualizados", "nubesincronizada"].forEach((n) => window.addEventListener(n, pintarFavoritos));
  }

  /* ======================= HISTORIAL ======================= */
  const fechaApi = (d) => `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
  const fechaCorta = (d) => d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  let pedidoHist = 0;

  function initHistorial() {
    $("#h-comb").innerHTML = opcionesComb(combPref);
    ["h-est", "h-comb", "h-dias"].forEach((id) => $("#" + id).addEventListener("change", cargarHistorial));
    let tRed = null; window.addEventListener("resize", () => { clearTimeout(tRed); tRed = setTimeout(() => ultimaSerie && dibujar(ultimaSerie), 150); });
    window.addEventListener("cambiotema", () => ultimaSerie && dibujar(ultimaSerie));
    refrescarHistorial();
    GR.mejorarSelector($("#h-est"));
    window.addEventListener("cercanascargadas", refrescarHistorial);
    GR.cargarCercanas();
  }
  function refrescarHistorial() {
    const sel = GR.leer("histSel", null) || $("#h-est").value;
    $("#h-est").innerHTML = opcionesEstaciones(sel);
    cargarHistorial();
  }

  async function cargarHistorial() {
    const id = $("#h-est").value, comb = $("#h-comb").value, dias = +$("#h-dias").value;
    const yo = ++pedidoHist;
    const est = estacionesConocidas().find((e) => e.id === id);
    if (!est) { dibujar(null, "Guarda gasolineras como favoritas o haz una búsqueda para ver su historial."); return; }
    GR.guardar("histSel", id);
    $("#h-estado").classList.remove("oculto");
    $("#h-tendencia").innerHTML = "";
    const hoy = new Date(), puntos = [];
    // el precio de hoy no espera a que llegue el histórico
    const deHoy = precioDe([est]).then(({ d }) => {
      const f = new Date(d.instante);
      return puntoDe(f, d.estaciones.filter((e) => e.idMunicipio === est.idMunicipio && e.precios[comb]).map((e) => ({ id: e.id, precio: e.precios[comb] })), id);
    }).catch(() => null);
    const fechas = [];
    for (let i = dias - 1; i >= 1; i--) { const d = new Date(hoy); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); fechas.push(d); }
    let fallos = 0;
    // 4 descargas a la vez; si las primeras fallan todas, el servicio está caído y no se insiste
    for (let i = 0; i < fechas.length && !(i >= 4 && fallos === i); i += 4) {
      const lote = fechas.slice(i, i + 4);
      const res = await Promise.all(lote.map((f) => GR.historicoMunicipio(fechaApi(f), est.idMunicipio, comb).catch(() => null)));
      if (yo !== pedidoHist) return;
      res.forEach((lista, j) => { if (lista) puntos.push(puntoDe(lote[j], lista, id)); else fallos++; });
    }
    const h = await deHoy;
    if (yo !== pedidoHist) return;
    if (h && !puntos.some((p) => p.clave === h.clave)) puntos.push(h);
    // Respaldo: precios oficiales que LitroGo ha ido registrando en este navegador
    const local = GR.leer("historial", {})[id] || {};
    let propios = 0;
    if (fallos) Object.entries(local).forEach(([k, pr]) => {
      const f = new Date(k + "T12:00:00");
      if (hoy - f <= dias * 86400000 && !puntos.some((p) => p.clave === k)) { puntos.push({ fecha: f, clave: k, precio: pr[comb] ?? null, media: null }); propios++; }
    });
    puntos.sort((a, b) => a.fecha - b.fecha);
    $("#h-estado").classList.add("oculto");
    const serie = puntos.filter((p) => p.precio || p.media);
    $("#h-fuente").textContent = `Fuente: histórico oficial del Ministerio (${est.municipio || "municipio"}).` + (fallos ? ` Faltan ${fallos} días que el servicio no ha devuelto${propios ? `; ${propios} se completan con lo registrado en este navegador` : ""}.` : "");
    dibujar(serie, fallos === fechas.length ? "El histórico oficial no responde ahora mismo. Inténtalo más tarde." : undefined);
    pintarTendencia(serie, comb);
  }
  function puntoDe(fecha, lista, id) {
    const pr = lista.map((x) => x.precio);
    return { fecha, clave: calc.claveDia(fecha), precio: lista.find((x) => x.id === id)?.precio ?? null, media: pr.length ? pr.reduce((s, p) => s + p, 0) / pr.length : null };
  }
  function pintarTendencia(serie, comb) {
    const cont = $("#h-tendencia"), te = calc.tendencia(serie.filter((p) => p.precio));
    if (!te) { cont.innerHTML = serie.length ? '<p class="ayuda">Para calcular una tendencia hacen falta al menos 7 días con precio. Prueba con un periodo más largo.</p>' : ""; return; }
    const f = (ms) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "long" }), cts = (n) => (Math.abs(n) * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 });
    const txt = { sube: `Está subiendo: ${cts(te.cambio)} céntimos en el periodo.`, baja: `Está bajando: ${cts(te.cambio)} céntimos en el periodo.`, estable: "Sin una tendencia clara: el precio se mantiene o cambia sin un patrón." }[te.sentido];
    cont.innerHTML = `<div class="tendencia ${te.sentido}">${icono(te.sentido === "estable" ? "grafica" : "bajada")}<div><b>${txt}</b>
      ${te.en3dias ? `<p>Si siguiera igual, en 3 días la ${GR.combustible(comb).nombre} estaría entre ${fmtPrecio(te.en3dias.min)} y ${fmtPrecio(te.en3dias.max)} €/L.</p>` : ""}
      <p class="ayuda">Cálculo orientativo a partir de ${te.n} precios oficiales, del ${f(te.desde)} al ${f(te.hasta)}. No es una previsión garantizada: los precios dependen del petróleo, los impuestos y cada gasolinera.</p></div></div>`;
  }

  let ultimaSerie = null;
  function dibujar(serie, mensaje) {
    ultimaSerie = serie;
    const svg = $("#grafica");
    const W = Math.max(320, svg.clientWidth || 800), H = 320;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.removeAttribute("preserveAspectRatio");
    const cAc = GR.colorTema("--acento") || "#00b86b", cAz = GR.colorTema("--azul") || "#2563eb", cRej = GR.colorTema("--borde") || "rgba(0,0,0,.08)", cTx = GR.colorTema("--texto-3") || "#86948e", cFondo = GR.colorTema("--card") || "#fff";
    ["h-hoy", "h-min", "h-max", "h-var"].forEach((k) => ($("#" + k).textContent = "--"));
    if (!serie || serie.length < 1) {
      svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="${cTx}" font-size="14">${esc(mensaje || "No hay datos para este combustible en el periodo elegido.")}</text>`;
      return;
    }
    const valores = serie.flatMap((p) => [p.precio, p.media]).filter(Boolean);
    let min = Math.min(...valores), max = Math.max(...valores);
    const pad = Math.max(0.01, (max - min) * 0.2); min -= pad; max += pad;
    const m = { l: 56, r: 18, t: 18, b: 34 };
    const x = (i) => m.l + (serie.length === 1 ? (W - m.l - m.r) / 2 : (i * (W - m.l - m.r)) / (serie.length - 1));
    const y = (v) => m.t + (1 - (v - min) / (max - min)) * (H - m.t - m.b);
    let h = `<defs><linearGradient id="gArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cAc}" stop-opacity="0.25"/><stop offset="1" stop-color="${cAc}" stop-opacity="0"/></linearGradient></defs>`;
    for (let k = 0; k <= 4; k++) {
      const v = min + ((max - min) * k) / 4, yy = y(v);
      h += `<line x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}" stroke="${cRej}"/><text x="${m.l - 8}" y="${yy + 4}" text-anchor="end" fill="${cTx}" font-size="11">${fmtPrecio(v)}</text>`;
    }
    const paso = Math.ceil(serie.length / Math.max(3, Math.floor((W - m.l - m.r) / 75)));
    serie.forEach((p, i) => { if ((serie.length - 1 - i) % paso === 0) h += `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" fill="${cTx}" font-size="11">${fechaCorta(p.fecha)}</text>`; });
    const linea = (campo) => serie.map((p, i) => (p[campo] ? [x(i), y(p[campo])] : null)).filter(Boolean);
    const lm = linea("media"), lp = linea("precio");
    if (lm.length > 1) h += `<polyline points="${lm.join(" ")}" fill="none" stroke="${cAz}" stroke-width="2" stroke-dasharray="5 5"/>`;
    if (lp.length > 1) h += `<polygon points="${lp[0][0]},${H - m.b} ${lp.join(" ")} ${lp[lp.length - 1][0]},${H - m.b}" fill="url(#gArea)"/><polyline points="${lp.join(" ")}" fill="none" stroke="${cAc}" stroke-width="3" stroke-linejoin="round"/>`;
    lp.forEach(([a, b]) => (h += `<circle cx="${a}" cy="${b}" r="4" fill="${cFondo}" stroke="${cAc}" stroke-width="2.5"/>`));
    const ancho = (W - m.l - m.r) / Math.max(1, serie.length - 1);
    serie.forEach((p, i) => (h += `<rect data-i="${i}" x="${x(i) - ancho / 2}" y="0" width="${ancho}" height="${H}" fill="transparent"/>`));
    svg.innerHTML = h;

    const tip = $("#h-tip");
    svg.onpointermove = svg.onpointerdown = (ev) => {
      const r = ev.target.closest("rect[data-i]"); if (!r) { tip.classList.add("oculto"); return; }
      const p = serie[+r.dataset.i];
      tip.innerHTML = `<b>${fechaCorta(p.fecha)}</b><br>Gasolinera: ${p.precio ? fmtPrecio(p.precio) + " €/L" : "sin dato"}<br>Media del municipio: ${p.media ? fmtPrecio(p.media) + " €/L" : "sin dato"}`;
      tip.classList.remove("oculto");
      const caja = svg.parentElement.getBoundingClientRect();
      tip.style.left = Math.min(ev.clientX - caja.left + 14, caja.width - 190) + "px";
      tip.style.top = ev.clientY - caja.top - 20 + "px";
    };
    svg.onpointerleave = () => tip.classList.add("oculto");

    const pr = serie.map((p) => p.precio).filter(Boolean);
    if (pr.length) {
      const ult = pr[pr.length - 1], pri = pr[0], dif = ult - pri;
      const ultimo = serie.filter((p) => p.precio).pop(), esHoy = ultimo.clave === GR.hoyClave();
      $("#h-hoy-t").textContent = esHoy ? "Precio hoy" : `Último precio (${fechaCorta(ultimo.fecha)})`;
      svg.setAttribute("aria-label", `Evolución del precio: de ${fmtPrecio(pri)} a ${fmtPrecio(ult)} euros por litro, mínimo ${fmtPrecio(Math.min(...pr))} y máximo ${fmtPrecio(Math.max(...pr))}.`);
      $("#h-hoy").textContent = fmtPrecio(ult) + " €";
      $("#h-min").textContent = fmtPrecio(Math.min(...pr)) + " €";
      $("#h-max").textContent = fmtPrecio(Math.max(...pr)) + " €";
      const v = $("#h-var");
      v.textContent = (dif > 0 ? "+" : dif < 0 ? "-" : "") + fmtPrecio(Math.abs(dif)) + " €";
      v.style.color = dif < 0 ? "var(--verde)" : dif > 0 ? "var(--rojo)" : "";
    }
  }

  /* ======================= ALERTAS ======================= */
  function initAlertas() {
    $("#a-comb").innerHTML = opcionesComb(combPref);
    $("#a-tipo").addEventListener("change", ajustarFormAlerta);
    $("#a-comb").addEventListener("change", sugerirObjetivo);
    $("#a-est").addEventListener("change", sugerirObjetivo);
    $("#a-crear").addEventListener("click", crearAlerta);
    $("#a-modo").addEventListener("change", ajustarFormAlerta);
    $("#a-radio").addEventListener("change", sugerirObjetivo);
    $("#a-comprobar").addEventListener("click", async (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      try { const n = await GR.comprobarAlertas(); await pintarAlertas(); if (!n) GR.toast("Alertas comprobadas", "Ninguna alerta nueva ha alcanzado su objetivo.", "ok"); }
      catch { GR.toast("Sin conexión", "No se pudieron descargar los precios.", "error"); }
      b.disabled = false;
    });
    $("#lista-alertas").addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-borrar]"); if (!b) return;
      GR.alertas.quitar(b.dataset.borrar); pintarAlertas();
    });
    const n = $("#n-activar");
    const estadoNotif = () => {
      if (!("Notification" in window)) { $("#n-estado").textContent = "Tu navegador no admite notificaciones; verás los avisos dentro de la web."; n.disabled = true; return; }
      if (Notification.permission === "granted") { $("#n-estado").textContent = "Activadas mientras LitroGo esté abierto en alguna pestaña."; n.textContent = "Activadas"; n.disabled = true; }
      else if (Notification.permission === "denied") { $("#n-estado").textContent = "Bloqueadas en los ajustes del navegador."; n.disabled = true; }
    };
    n.addEventListener("click", async () => { try { await Notification.requestPermission(); } catch {} estadoNotif(); });
    estadoNotif();
    initPush();
    ["datosactualizados", "nubesincronizada", "alertasavisadas"].forEach((e) => window.addEventListener(e, pintarAlertas));
    refrescarAlertas();
    GR.mejorarSelector($("#a-est"));
    window.addEventListener("cercanascargadas", refrescarAlertas);
    GR.cargarCercanas();
  }
  /* Avisos con la web cerrada: solo si el servidor los tiene activados (clave VAPID en js/config.js) */
  function initPush() {
    const push = GR.nube?.push, fila = $("#push-fila"), b = $("#push-activar");
    if (!push?.disponible()) return;
    fila.classList.remove("oculto");
    const pintar = async () => {
      const on = await push.activa().catch(() => false), u = GR.nube.usuario();
      b.textContent = on ? "Desactivar" : "Activar"; b.dataset.on = on ? "1" : "";
      $("#push-estado").textContent = on ? "Activados en este dispositivo." : u ? "Te llegarán aunque no tengas LitroGo abierto." : "Necesitas entrar en tu cuenta.";
    };
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        if (b.dataset.on) await push.desactivar();
        else { b.textContent = "Activando…"; $("#push-estado").textContent = "Puede tardar hasta medio minuto."; if ((await Notification.requestPermission()) !== "granted") throw new Error("Permite las notificaciones en el navegador para activarlos."); await push.activar(); }
      } catch (err) { GR.toast("Avisos con la web cerrada", err.message, "alerta", 8000); }
      b.disabled = false; pintar();
    });
    ["cambiosesion", "avisospush"].forEach((e) => window.addEventListener(e, pintar)); pintar();
  }
  function refrescarAlertas() {
    $("#a-est").innerHTML = opcionesEstaciones(GR.leer("histSel", null));
    ajustarFormAlerta();
    pintarAlertas();
  }
  function ajustarFormAlerta() {
    const zona = $("#a-tipo").value === "zona";
    $("#a-est-campo").classList.toggle("oculto", zona);
    $("#a-radio-campo").classList.toggle("oculto", !zona);
    $("#a-obj-campo").classList.toggle("oculto", $("#a-modo").value === "bajada");
    sugerirObjetivo();
  }
  let turnoObj = 0, mejorAhora = null;
  async function sugerirObjetivo() {
    const turno = ++turnoObj, a = leerFormAlerta(), ay = $("#a-ayuda");
    mejorAhora = null;
    if (!a) { ay.textContent = $("#a-tipo").value === "zona" ? "Haz primero una búsqueda en el buscador para fijar la zona." : "Elige una gasolinera."; return; }
    const zona = a.tipo === "zona" ? `Zona: ${a.zona}. ` : "";
    ay.textContent = zona + "Consultando el precio actual...";
    try {
      const r = GR.evaluarAlerta(a, await GR.datosAlertas([a]));
      if (turno !== turnoObj) return;
      if (!r) { ay.textContent = `${zona}Ahora no hay ningún precio de ${GR.combustible(a.combustible).nombre} aquí.`; return; }
      mejorAhora = r.precio;
      $("#a-obj").value = (Math.floor((r.precio - 0.02) * 1000) / 1000).toFixed(3);
      ay.textContent = `${zona}Ahora mismo el mejor precio es ${fmtPrecio(r.precio)} €/L.` + ($("#a-modo").value === "bajada" ? " Te avisaremos en cuanto baje de ahí, y otra vez cada vez que baje más." : "");
    } catch { if (turno === turnoObj) ay.textContent = zona + "No se pudo consultar el precio actual."; }
  }
  function leerFormAlerta() {
    const tipo = $("#a-tipo").value, comb = $("#a-comb").value, objetivo = parseFloat($("#a-obj").value);
    if (tipo === "zona") {
      const u = GR.leer("ultimoOrigen", null); if (!u) return null;
      return { tipo, combustible: comb, objetivo, lat: u.lat, lon: u.lon, radio: Math.min(50, Math.max(1, +$("#a-radio").value || 10)), zona: (u.direccionReal || u.nombre || "Tu ubicación").split(",").slice(0, 2).join(",") };
    }
    const e = estacionesConocidas().find((x) => x.id === $("#a-est").value); if (!e) return null;
    return { tipo, combustible: comb, objetivo, estacionId: e.id, lat: e.lat, lon: e.lon, radio: 1, nombre: `${e.rotulo} - ${e.municipio}` };
  }
  async function crearAlerta() {
    const a = leerFormAlerta();
    if (!a) { GR.toast("Falta información", "Haz una búsqueda en el buscador antes de crear la alerta.", "error"); return; }
    if ($("#a-modo").value === "bajada") {
      if (!mejorAhora) { GR.toast("Sin precio actual", "No sabemos el precio de ahora, así que no podemos detectar una bajada. Inténtalo en unos minutos.", "error"); return; }
      a.objetivo = Math.round((mejorAhora - 0.001) * 1000) / 1000;
    }
    if (!(a.objetivo > 0.2 && a.objetivo < 9.999)) { GR.toast("Precio no válido", "Indica un precio objetivo en euros por litro, por ejemplo 1,450.", "error"); return; }
    const clave = (x) => [x.tipo, x.combustible, x.objetivo, x.estacionId || "", x.lat, x.lon, x.radio].join("|");
    if (GR.alertas.todas().some((x) => clave(x) === clave(a))) { GR.toast("Ya tienes esa alerta", "No hace falta crearla otra vez.", "alerta"); return; }   // también un doble clic
    GR.alertas.anadir(a);
    GR.toast("Alerta creada", `Te avisaremos cuando ${GR.combustible(a.combustible).nombre} esté a ${fmtPrecio(a.objetivo)} €/L o menos.`, "ok");
    try { await GR.comprobarAlertas(); } catch {}
    pintarAlertas();
  }
  async function pintarAlertas() {
    const l = GR.alertas.todas(), cont = $("#lista-alertas");
    if (!l.length) { cont.innerHTML = `<div class="vacio"><div class="icono-grande">${icono("campana")}</div><h3>Sin alertas</h3><p>Crea tu primera alerta y deja que los precios vengan a ti.</p></div>`; return; }
    let d = null; try { d = await GR.datosAlertas(l); } catch {}
    cont.innerHTML = GR.alertas.todas().map((a) => {
      const r = d ? GR.evaluarAlerta(a, d) : null;
      const estado = !r ? '<span class="pill">Sin datos</span>' : r.cumple ? `<span class="pill ok">Objetivo alcanzado: ${fmtPrecio(r.precio)} €</span>` : `<span class="pill warn">Ahora ${fmtPrecio(r.precio)} € · faltan ${fmtPrecio(r.precio - a.objetivo)} €</span>`;
      const donde = a.tipo === "zona" ? `En ${a.radio} km de ${esc(a.zona || "la zona elegida")}` : esc(a.nombre || "Gasolinera " + (a.estacionId || ""));
      const ir = r && r.cumple ? `<a class="btn btn-maps btn-peq" href="${GR.urlMaps(r.estacion)}" target="_blank" rel="noopener">${icono("ruta")}Ir</a>` : "";
      return `<div class="item">
        <span class="inicial" style="width:42px;height:42px;background:${r && r.cumple ? "var(--grad)" : "var(--grad-fria)"};color:${r && r.cumple ? "var(--sobre-acento)" : "#fff"}">${icono("bajada")}</span>
        <div><h3>${GR.combustible(a.combustible).nombre} a ${fmtPrecio(a.objetivo)} €/L o menos</h3><p>${donde}${r && r.cumple ? " · " + esc(r.estacion.rotulo) + ", " + esc(r.estacion.municipio) : ""}</p><div class="precios">${estado}</div></div>
        <div class="der">${ir}<button class="btn btn-fantasma btn-peq" data-borrar="${esc(a.id)}" aria-label="Eliminar alerta">${icono("papelera")}</button></div></div>`;
    }).join("");
  }

  /* ======================= OPINIONES ======================= */
  let notaElegida = 0;
  function initOpiniones() {
    const est = $("#o-estrellas");
    const pintarEstrellas = () => {
      est.innerHTML = [1, 2, 3, 4, 5].map((i) => `<button type="button" data-n="${i}" class="${i <= notaElegida ? "on" : ""}" aria-pressed="${i === notaElegida}" aria-label="${i} ${i === 1 ? "estrella" : "estrellas"}">${icono("estrella", "")}</button>`).join("");
    };
    est.addEventListener("click", (ev) => { const b = ev.target.closest("[data-n]"); if (b) { notaElegida = +b.dataset.n; pintarEstrellas(); est.querySelector(`[data-n="${notaElegida}"]`).focus(); } });
    est.addEventListener("mouseover", (ev) => { const b = ev.target.closest("[data-n]"); if (b) est.querySelectorAll("button").forEach((x) => x.classList.toggle("on", +x.dataset.n <= +b.dataset.n)); });
    est.addEventListener("mouseleave", pintarEstrellas);
    pintarEstrellas();
    $("#o-nombre").value = GR.leer("nombre", "");
    $("#o-est").addEventListener("change", pintarOpiniones);
    $("#form-opinion").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const id = $("#o-est").value;
      if (!id) { GR.toast("Elige una gasolinera", "Primero busca gasolineras en el buscador.", "error"); return; }
      if (!notaElegida) { GR.toast("Falta la valoración", "Marca de 1 a 5 estrellas.", "error"); return; }
      const nombre = $("#o-nombre").value.trim(), texto = $("#o-texto").value.trim();
      if (!nombre || !texto) return;
      if (texto.length < 10) { GR.toast("Comentario muy corto", "Escribe al menos 10 caracteres.", "error"); return; }
      if (/https?:\/\/|www\./i.test(texto)) { GR.toast("Sin enlaces, por favor", "Las opiniones no pueden llevar direcciones web.", "error"); return; }
      if (GR.nube?.configurada && !GR.nube.usuario()) {
        GR.toast("Entra para publicar", "Las opiniones públicas necesitan una cuenta. Entra o créala en Mi cuenta; tu texto se queda aquí escrito.", "alerta", 8000);
        return;
      }
      const b = ev.target.querySelector('button[type="submit"]'); b.disabled = true;
      let visible = true;
      try {
        if (GR.nube?.configurada) visible = (await GR.nube.publicarOpinion(id, { nota: notaElegida, texto })) === "publicada";
        else GR.opiniones.anadir(id, { nombre, nota: notaElegida, texto });
        GR.guardar("nombre", nombre);
        $("#o-texto").value = ""; notaElegida = 0; pintarEstrellas();
        GR.toast("Gracias por tu opinión", !visible ? "Se ha guardado, pero está pendiente de revisión porque otras personas la habían reportado." : GR.nube?.configurada ? "Ya es pública." : "Se ha guardado en este dispositivo.", "ok");
        pintarOpiniones();
      } catch (err) { GR.toast("No se ha publicado", err.message, "error", 8000); }
      b.disabled = false;
    });
    $("#lista-opiniones").addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-op]"); if (!b) return;
      const id = $("#o-est").value;
      try {
        if (b.dataset.op === "borrar") {
          if (!confirm("¿Borrar tu opinión sobre esta gasolinera?")) return;
          if (b.dataset.id) await GR.nube.borrarOpinion(b.dataset.id); else GR.opiniones.quitar(id);
          GR.toast("Opinión borrada", "", "ok"); pintarOpiniones();
        } else {
          if (!GR.nube.usuario()) return GR.toast("Entra para reportar", "Necesitas una cuenta para avisar de una opinión inadecuada.", "alerta");
          const sel = document.createElement("select");
          sel.className = "motivo-reporte"; sel.dataset.motivo = b.dataset.id; sel.setAttribute("aria-label", "Motivo del reporte");
          sel.innerHTML = '<option value="">¿Qué problema tiene?</option><option value="spam">Publicidad o spam</option><option value="ofensiva">Insultos u ofensas</option><option value="falsa">Falsa o engañosa</option><option value="otra">Otro (datos personales...)</option>';
          b.replaceWith(sel); sel.focus();
        }
      } catch (err) { GR.toast("No se pudo hacer", err.message, "error", 7000); }
    });
    $("#lista-opiniones").addEventListener("change", async (ev) => {
      const sel = ev.target.closest("[data-motivo]"); if (!sel?.value) return;
      sel.disabled = true;
      try { await GR.nube.reportarOpinion(sel.dataset.motivo, sel.value); GR.toast("Gracias por avisar", "Las opiniones con varios reportes se ocultan hasta revisarlas.", "ok"); }
      catch (err) { GR.toast("No se pudo hacer", err.message, "error", 7000); }
      pintarOpiniones();
    });
    window.addEventListener("cambiosesion", pintarOpiniones);
    GR.mejorarSelector($("#o-est"));
    let elegidaOp = false;
    $("#o-est").addEventListener("change", () => { elegidaOp = true; });
    window.addEventListener("cercanascargadas", () => {
      // si la persona aún no ha elegido, se muestra la más cercana
      if (!elegidaOp && !new URLSearchParams(location.search).get("estacion")) $("#o-est").value = "";
      refrescarOpiniones(); pintarFicha();
    });
    GR.cargarCercanas();
    const avisoOp = document.querySelector("#sec-opiniones .aviso span");
    if (avisoOp && GR.nube?.configurada) avisoOp.textContent = "Las opiniones son públicas y se publican con tu cuenta, con el nombre que elijas en Mi cuenta. Para cambiar la tuya, publícala otra vez; también puedes borrarla.";
    refrescarOpiniones();
  }
  function refrescarOpiniones() {
    const param = new URLSearchParams(location.search).get("estacion");
    $("#o-est").innerHTML = opcionesEstaciones(param || $("#o-est").value);
    pintarOpiniones();
  }
  let turnoOp = 0;
  async function pintarOpiniones() {
    const id = $("#o-est").value, turno = ++turnoOp;
    let l = id ? GR.opiniones.de(id) : [];
    let media = GR.opiniones.media(id), caido = false;
    if (id && GR.nube?.configurada) {
      try {
        const r = await GR.nube.opinionesDe(id);
        if (turno !== turnoOp) return;
        if (r) { l = r.lista; media = r.media; }
        else caido = true;
      } catch (err) { console.warn(err); if (turno !== turnoOp) return; caido = true; }
    }
    $("#o-resumen").innerHTML = id ? `<div class="resumen-op"><div class="nota-media">${media ? media.toFixed(1).replace(".", ",") : "--"}</div>
      <div>${GR.estrellasHTML(media || 0, false)}<div style="color:var(--texto-3);font-size:.85rem">${l.length} ${l.length === 1 ? "opinión" : "opiniones"}</div></div></div>` : "";
    $("#lista-opiniones").innerHTML = !id ? "" : l.length
      ? l.map((o) => `<div class="opinion"><div class="cab"><span class="autor"><span class="inicial" style="width:30px;height:30px;font-size:.75rem">${esc(GR.iniciales(o.nombre))}</span>${esc(o.nombre)}${o.mia || !o.id ? ' <span class="pill ok">tuya</span>' : ""}</span>${GR.estrellasHTML(o.nota)}</div>
          <p>${esc(o.texto)}</p><div class="fecha">${new Date(o.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}
            ${o.mia || !o.id ? `<button type="button" class="enlace" data-op="borrar" data-id="${esc(o.id || "")}">Borrar</button>` : `<button type="button" class="enlace" data-op="reportar" data-id="${esc(o.id)}">Reportar</button>`}</div></div>`).join("")
      : caido ? `<div class="vacio" style="padding:30px"><h3 style="margin-top:0">Opiniones no disponibles</h3><p>El servidor de opiniones no responde ahora mismo. El resto de la página funciona con normalidad.</p></div>`
      : `<div class="vacio" style="padding:30px"><h3 style="margin-top:0">Todavía no hay opiniones</h3><p>Sé el primero en valorar esta gasolinera.</p></div>`;
  }

  /* ======================= INICIO ======================= */
  function initInicio() {
    const u = GR.leer("ultimaBusqueda", null);
    const caja = $("#tu-zona");
    if (u && caja) {
      const c = GR.combustible(u.combustible);
      caja.innerHTML = `<div class="zona-cab"><div><span class="lbl">Tu última búsqueda</span><h2>${esc((u.nombre || "Tu zona").split(",").slice(0, 2).join(","))} · ${c.nombre}</h2></div><a class="btn btn-sec btn-peq" href="buscador.html">${icono("buscar")}Ver resultados</a></div>
        <div class="zona-datos"><div><span>Más barata</span><b class="verde">${fmtPrecio(u.barata)} €/L</b><small>${esc(u.estacionBarata || "")}</small></div>
        <div><span>Media de la zona</span><b>${fmtPrecio(u.media)} €/L</b><small>${u.radio} km a la redonda</small></div>
        <div><span>Ahorro en 50 L</span><b class="acento">${fmtEuros((u.media - u.barata) * 50)}</b><small>frente a la media</small></div></div>`;
      caja.classList.remove("oculto");
    }
    oportunidadInicio();
    const n = { repostajes: GR.repostajes.todos().length, favoritos: GR.favoritos.todos().length, alertas: GR.alertas.todas().length, comparar: GR.comparar.todas().length };
    document.querySelectorAll("[data-contador]").forEach((el) => { const v = n[el.dataset.contador]; if (v) { el.textContent = v; el.classList.remove("oculto"); } });
    const q = $("#inicio-form");
    if (q) {
      q.addEventListener("submit", (ev) => { ev.preventDefault(); const t = $("#inicio-dir").value.trim(); location.href = t ? "buscador.html?q=" + encodeURIComponent(t) : "buscador.html?ubicacion=1"; });
      $("#inicio-ubicacion").addEventListener("click", () => { GR.guardar("prefUbicacion", "si"); location.href = "buscador.html?ubicacion=1"; });
    }
    // Pregunta por la ubicación la primera vez
    const m = $("#modal-ubicacion");
    if (m && GR.leer("prefUbicacion", null) === null) {
      GR.abrirModal(m, $("#modal-si"));
      $("#modal-si").onclick = () => { GR.guardar("prefUbicacion", "si"); location.href = "buscador.html?ubicacion=1"; };
      $("#modal-no").onclick = () => { GR.cerrarModal(); GR.guardar("prefUbicacion", "no"); $("#inicio-dir").focus(); };
    }
  }
  /* Oportunidad: la gasolinera con menor coste real en la última zona, si de verdad ahorra frente a la media */
  async function oportunidadInicio() {
    const o = GR.leer("ultimoOrigen", null), caja = $("#oportunidad"); if (!o || !caja) return;
    const p = GR.perfil.leer(), c = GR.combustible(p.combustible);
    try {
      const d = await GR.datosZona(o.lat, o.lon, p.radio);
      const l = d.estaciones.filter((e) => e.tipoVenta !== "R").map((e) => ({ ...e, recta: GR.distanciaKm(o.lat, o.lon, e.lat, e.lon) })).filter((e) => e.recta <= p.radio).map((e) => ({ ...e, km: e.recta * 1.3 }));
      const op = calc.oportunidad(l, c.id, { litros: p.deposito, consumo: p.consumo });
      if (!op || op.ahorro < 1) return;
      const e = op.estacion;
      caja.innerHTML = `${GR.logoHTML(e.rotulo, "grande")}<div class="op-info"><span class="lbl">Oportunidad en tu última zona</span><h2>Ahorra ${fmtEuros(op.ahorro)} en tu próximo depósito</h2>
        <p>${esc(e.rotulo)}, ${esc(e.direccion)} (${esc(e.municipio)}): ${c.nombre} a <b>${fmtPrecio(op.precio)} €/L</b>. La media de ${op.n} gasolineras es ${fmtPrecio(op.media)} €/L.</p>
        <p class="ayuda">Llenando ${p.deposito} L y descontando el combustible del viaje, a unos ${fmtKm(e.km)}. Precios oficiales del ${esc(d.fecha.replace(/:\d\d$/, ""))}.</p></div>
        <a class="btn btn-maps btn-peq" href="${GR.urlMaps(e, o)}" target="_blank" rel="noopener">${icono("ruta")}Cómo llegar</a>`;
      caja.classList.remove("oculto");
    } catch {}
  }

  /* ======================= COMPARADOR =======================
     Arriba: las gasolineras más cercanas a la ubicación de la persona (o a la dirección
     que escriba), con precio y distancia, para marcar hasta 4.
     Abajo: la tabla con todas ellas lado a lado.                                   */
  const cerca = { origen: null, lista: [], orden: "distancia", comb: combPref, mostrar: 12, rutas: new Map(), turno: 0 };
  const rutaDe = (e) => (cerca.origen ? cerca.rutas.get(e.id) : null);
  const kmDe = (e) => { const r = rutaDe(e); return r ? r.km : e.kmRecta; };

  function initComparador() {
    $("#cmp-litros").value = GR.perfil.leer().deposito;
    $("#cerca-comb").innerHTML = opcionesComb(cerca.comb);
    $("#cerca-ubic").innerHTML = `${icono("mira")}Usar mi ubicación`;

    $("#cerca-comb").addEventListener("change", (ev) => { cerca.comb = ev.target.value; GR.guardar("combustible", cerca.comb); calcularCerca(); pintarComparador(); });
    $("#cerca-orden").addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-orden]"); if (!b) return;
      cerca.orden = b.dataset.orden;
      $("#cerca-orden").querySelectorAll("button").forEach((x) => x.classList.toggle("activo", x === b));
      pintarCerca();
    });
    $("#cerca-ubic").addEventListener("click", () => { GR.guardar("prefUbicacion", "si"); ubicarme(true); });
    $("#cerca-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const t = $("#cerca-texto").value.trim(); if (!t) { $("#cerca-texto").focus(); return; }
      const turno = ++turnoOrigen;
      $("#cerca-origen").innerHTML = '<span class="spinner peq"></span> Buscando la dirección...';
      try {
        const r = await GR.geocodificar(t); if (turno !== turnoOrigen) return;
        if (!r.length) { GR.toast("No encontrada", "Prueba con otra dirección, una ciudad o un código postal.", "alerta"); pintarOrigenCerca(); return; }
        fijarOrigen({ lat: r[0].lat, lon: r[0].lon, nombre: r[0].nombre });
      } catch { if (turno !== turnoOrigen) return; GR.toast("Sin conexión", "No se pudo buscar la dirección. Inténtalo de nuevo.", "alerta"); pintarOrigenCerca(); }
    });
    $("#cerca-lista").addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-sel]"); if (!b) return;
      const e = cerca.lista.find((x) => x.id === b.dataset.sel); if (!e) return;
      const r = GR.comparar.alternar(e);
      if (r === null) { GR.toast("Ya tienes 4", "Quita una de las seleccionadas para elegir otra.", "alerta"); b.classList.add("sacude"); setTimeout(() => b.classList.remove("sacude"), 400); return; }
      pintarCerca(); pintarComparador();
      if (r && GR.comparar.todas().length === GR.comparar.max) {
        GR.toast("Comparación lista", "Tienes 4 gasolineras seleccionadas. Mira la tabla de abajo.", "ok");
        setTimeout(() => $("#caja-cmp").scrollIntoView({ behavior: "smooth", block: "start" }), 250);
      }
    });
    $("#cerca-mas").addEventListener("click", () => { cerca.mostrar += 12; pintarCerca(); });

    $("#cmp-anadir").addEventListener("click", () => {
      const id = $("#cmp-est").value; if (!id) return;
      const e = estacionesConocidas().find((x) => x.id === id);
      if (!e || GR.comparar.tiene(id)) return;
      if (GR.comparar.alternar(e) === null) { GR.toast("Ya tienes 4", "Quita una para añadir otra.", "alerta"); return; }
      pintarCerca(); pintarComparador();
    });
    $("#cmp-litros").addEventListener("input", pintarComparador);
    $("#cmp-vaciar").addEventListener("click", () => { GR.comparar.todas().forEach((e) => GR.comparar.quitar(e.id)); pintarCerca(); pintarComparador(); });
    $("#cmp-tabla").addEventListener("click", (ev) => {
      const q = ev.target.closest("[data-quitar-cmp]"); if (q) { GR.comparar.quitar(q.dataset.quitarCmp); pintarCerca(); pintarComparador(); }
    });
    window.addEventListener("storage", (ev) => { if (ev.key === "gr_comparar") { pintarCerca(); pintarComparador(); } });

    // Punto de partida: primero el último conocido (al momento) y después la ubicación real
    window.addEventListener("datosactualizados", () => { if (cerca.origen) calcularCerca(true); pintarComparador(); });
    const ultimo = GR.leer("ultimoOrigen", null);
    const pref = GR.leer("prefUbicacion", null);
    if (ultimo) fijarOrigen(ultimo, false);
    if (pref !== "no") ubicarme(false, !!ultimo);
    else if (!ultimo) sinOrigen();
    pintarComparador();
  }

  function sinOrigen(msg) {
    $("#cerca-origen").textContent = msg || "Comparte tu ubicación o escribe una dirección para ver las gasolineras cercanas.";
    $("#cerca-lista").innerHTML = `<div class="vacio"><div class="icono-grande">${icono("mira")}</div><h3>¿Dónde estás?</h3><p>Pulsa "Usar mi ubicación" o escribe una dirección y te enseñamos las gasolineras más cercanas con su precio.</p></div>`;
  }

  let turnoOrigen = 0; // lo último que ha pedido la persona manda sobre una respuesta que llega tarde
  async function ubicarme(pulsado, hayAlternativa = false) {
    const turno = ++turnoOrigen;
    if (pulsado || !cerca.origen) $("#cerca-origen").innerHTML = '<span class="spinner peq"></span> Obteniendo tu ubicación...';
    try {
      const p = await GR.pedirUbicacion({ forzar: pulsado }); if (turno !== turnoOrigen) return;
      fijarOrigen({ lat: p.lat, lon: p.lon, nombre: "Tu ubicación", porIP: !!p.porIP, precision: p.precision });
      if (p.porIP && pulsado) GR.toast("Ubicación aproximada", "Te situamos por tu conexión a internet. Escribe tu dirección para afinar.", "alerta", 8000);
    } catch (err) {
      if (turno !== turnoOrigen) return;
      if (pulsado) GR.toast("No se pudo obtener tu ubicación", err.message || "Escribe tu dirección.", "alerta", 9000);
      if (cerca.origen) pintarOrigenCerca();
      else if (!hayAlternativa) sinOrigen("No hemos podido saber dónde estás. Escribe una dirección para ver las gasolineras cercanas.");
    }
  }

  function fijarOrigen(o, guardarlo = true) {
    cerca.origen = o; cerca.rutas = new Map(); cerca.mostrar = 12;
    if (guardarlo) GR.guardar("ultimoOrigen", o);
    pintarOrigenCerca();
    if (!o.direccionReal && o.nombre === "Tu ubicación") {
      GR.direccionDe(o.lat, o.lon).then((d) => { if (d && cerca.origen === o) { o.direccionReal = d; pintarOrigenCerca(); GR.guardar("ultimoOrigen", o); } });
    }
    calcularCerca();
  }

  function pintarOrigenCerca() {
    const o = cerca.origen; if (!o) return;
    let t = o.nombre === "Tu ubicación" ? `Desde tu ubicación${o.direccionReal ? ": " + esc(o.direccionReal) : ""}` : `Desde ${esc((o.direccionReal || o.nombre || "").split(",").slice(0, 2).join(","))}`;
    if (o.porIP) t += ' <em class="impreciso">(aproximada)</em>';
    $("#cerca-origen").innerHTML = t;
  }

  async function calcularCerca(callado = false) {
    const o = cerca.origen; if (!o) return;
    const turno = ++cerca.turno, radio = Math.max(5, GR.leer("radio", 10));
    if (callado !== true) {
      cerca.cargado = false;
      $("#cerca-lista").innerHTML = '<div class="cerca-esq"></div>'.repeat(6);
      $("#cerca-ayuda").textContent = "Descargando precios oficiales...";
    }
    let d;
    try { d = await GR.datosZona(o.lat, o.lon, Math.max(25, radio)); }
    catch {
      if (turno !== cerca.turno) return;
      $("#cerca-lista").innerHTML = `<div class="vacio"><div class="icono-grande">${icono("info")}</div><h3>No se pudieron descargar los precios</h3><p>El servicio del Ministerio no responde ahora mismo. Inténtalo en unos minutos. Si estás fuera de la Unión Europea, el Ministerio no admite la conexión.</p><p style="margin-top:14px"><button class="btn btn-sec btn-peq" id="cerca-reintentar" type="button">Reintentar</button></p></div>`;
      $("#cerca-reintentar").onclick = () => calcularCerca(); $("#cerca-ayuda").textContent = ""; return;
    }
    if (turno !== cerca.turno) return;
    const todas = d.estaciones
      .filter((e) => e.precios[cerca.comb])
      .map((e) => ({ ...e, kmRecta: GR.distanciaKm(o.lat, o.lon, e.lat, e.lon) }))
      .sort((a, b) => a.kmRecta - b.kmRecta);
    let lista = todas.filter((e) => e.kmRecta <= radio);
    if (lista.length < 8) lista = todas.slice(0, 8); // zonas con pocas gasolineras: las 8 más próximas
    cerca.lista = lista.slice(0, 48);
    cerca.cargado = true;
    pintarCerca();
    // distancia real por carretera (la misma que dará "Cómo llegar")
    try {
      const r = await GR.distanciasCarretera(o, cerca.lista);
      if (turno !== cerca.turno) return;
      cerca.lista.forEach((e, i) => r[i] && cerca.rutas.set(e.id, r[i]));
      pintarCerca(); pintarComparador();
    } catch (err) { console.warn("Distancias por carretera:", err); }
  }

  function pintarCerca() {
    const cont = $("#cerca-lista");
    const sel = new Set(GR.comparar.todas().map((e) => e.id));
    const n = sel.size, lleno = n >= GR.comparar.max;
    $("#cmp-cuenta").textContent = `${n} de ${GR.comparar.max}`;
    $("#cerca-puntos").querySelectorAll("i").forEach((p, i) => p.classList.toggle("on", i < n));
    if (!cerca.origen) return;
    if (!cerca.lista.length) {
      if (cerca.cargado) cont.innerHTML = `<div class="vacio"><h3 style="margin-top:0">Ninguna gasolinera vende ${esc(GR.combustible(cerca.comb).nombre)} cerca</h3><p>Prueba con otro combustible.</p></div>`;
      return;
    }
    const comb = cerca.comb;
    const l = [...cerca.lista].sort(cerca.orden === "precio" ? (a, b) => a.precios[comb] - b.precios[comb] || kmDe(a) - kmDe(b) : (a, b) => kmDe(a) - kmDe(b));
    const precios = cerca.lista.map((e) => e.precios[comb]);
    const min = Math.min(...precios), max = Math.max(...precios);
    const masCerca = cerca.lista.reduce((a, b) => (kmDe(b) < kmDe(a) ? b : a));
    const visibles = l.slice(0, cerca.mostrar);
    cont.innerHTML = visibles.map((e, i) => {
      const p = e.precios[comb], r = rutaDe(e), esSel = sel.has(e.id);
      const nivel = max - min < 0.005 ? "medio" : p - min <= (max - min) / 3 ? "bajo" : p - min >= (2 * (max - min)) / 3 ? "alto" : "medio";
      const insignias = [p === min ? '<span class="cerca-ins barata">Más barata</span>' : "", e.id === masCerca.id ? '<span class="cerca-ins">Más cerca</span>' : ""].join("");
      return `<button type="button" class="cerca-tarjeta ${esSel ? "sel" : ""} ${lleno && !esSel ? "bloq" : ""}" data-sel="${esc(e.id)}" aria-pressed="${esSel}" style="animation-delay:${Math.min(i, 11) * 25}ms">
        <span class="cerca-check">${icono("check")}</span>
        ${GR.logoHTML(e.rotulo)}
        <span class="cerca-info">
          <b>${esc(e.rotulo)}</b>
          <small>${esc(e.direccion)}, ${esc(e.municipio)}</small>
          <span class="cerca-meta"><span class="cerca-dist">${icono("ruta")}${fmtKm(kmDe(e))}${r ? ` · ${Math.max(1, Math.round(r.min))} min` : " en línea recta"}</span>${insignias}</span>
        </span>
        <span class="cerca-precio ${nivel}"><strong>${fmtPrecio(p)}</strong><small>€/L</small></span>
      </button>`;
    }).join("");
    $("#cerca-mas").classList.toggle("oculto", l.length <= cerca.mostrar);
    const fuente = cerca.rutas.size ? `Distancias por carretera (${GR.fuenteDistancias()}).` : "Calculando distancias por carretera...";
    $("#cerca-ayuda").textContent = `${cerca.lista.length} gasolineras con ${GR.combustible(comb).nombre} cerca. ${fuente} ${lleno ? "Ya tienes 4: quita una para elegir otra." : "Toca una tarjeta para añadirla a la comparación."}`;
  }

  let turnoCmp = 0;
  async function pintarComparador() {
    const turno = ++turnoCmp;
    const sel = GR.comparar.todas(), cont = $("#cmp-tabla");
    const lleno = sel.length >= GR.comparar.max;
    // selector secundario: favoritas y recientes que no estén ya en la lista de cercanas
    const enLista = new Set([...sel.map((e) => e.id), ...cerca.lista.map((e) => e.id)]);
    const hayGuardadas = !lleno && estacionesConocidas().some((e) => !enLista.has(e.id));
    $("#cmp-guardadas").classList.toggle("oculto", !hayGuardadas);
    if (hayGuardadas) $("#cmp-est").innerHTML = opcionesEstaciones(null, enLista);
    $("#cmp-vaciar").classList.toggle("oculto", !sel.length);
    $("#cmp-cuenta").textContent = `${sel.length} de ${GR.comparar.max}`;
    if (!sel.length) {
      cont.innerHTML = `<div class="vacio"><div class="icono-grande">${icono("comparar")}</div><h3>Elige hasta 4 gasolineras</h3><p>Toca las tarjetas de arriba y aquí verás todos sus precios lado a lado y lo que cuesta llenar el depósito en cada una.</p></div>`;
      return;
    }
    pintarTablaCmp(sel, new Map());
    const act = new Map();
    let fallo = false;
    try { (await precioDe(sel)).mapa.forEach((e, id) => act.set(id, e)); } catch { fallo = true; }
    if (turno === turnoCmp) pintarTablaCmp(GR.comparar.todas(), act, fallo);
  }
  function pintarTablaCmp(sel, act, fallo) {
    const cont = $("#cmp-tabla");
    const est = sel.map((e) => act.get(e.id) || e).map((e) => ({ ...e, precios: e.precios || {} }));
    const origen = cerca.origen || GR.leer("ultimoOrigen", null);
    const litros = Math.max(1, parseFloat($("#cmp-litros").value) || 50);
    const pref = cerca.comb;
    const filas = GR.COMBUSTIBLES.filter((c) => est.some((e) => e.precios[c.id]));
    const minDe = (c) => Math.min(...est.map((e) => e.precios[c] || Infinity));
    let h = '<div class="tabla-scroll" role="region" aria-label="Tabla de precios" tabindex="0"><table class="tabla-cmp"><thead><tr><th></th>';
    est.forEach((e) => {
      const r = rutaDe(e);
      const dist = r ? `${fmtKm(r.km)} · ${Math.max(1, Math.round(r.min))} min` : origen ? fmtKm(GR.distanciaKm(origen.lat, origen.lon, e.lat, e.lon)) + " en línea recta" : "";
      h += `<th><div class="cmp-cab">${GR.logoHTML(e.rotulo)}<div><b>${esc(e.rotulo)}</b><small>${esc(e.direccion)}, ${esc(e.municipio)}</small>${dist ? `<small>${dist}</small>` : ""}</div><button type="button" class="btn-x" data-quitar-cmp="${esc(e.id)}" aria-label="Quitar">${icono("cerrar")}</button></div></th>`;
    });
    h += "</tr></thead><tbody>";
    filas.forEach((c) => {
      const min = minDe(c.id);
      h += `<tr class="${c.id === pref ? "fila-pref" : ""}"><th>${c.nombre}${c.id === pref ? ' <span class="pill ok">tu combustible</span>' : ""}</th>`;
      est.forEach((e) => { const p = e.precios[c.id]; h += `<td class="${p && p === min && est.length > 1 ? "mejor" : ""}">${p ? fmtPrecio(p) + " €/L" : '<span class="nd">No vende</span>'}</td>`; });
      h += "</tr>";
    });
    const cp = GR.combustible(pref), consumo = GR.perfil.leer().consumo;
    if (fallo) h += `<tr><td colspan="${est.length + 1}" class="txt">El Ministerio no responde: son los precios de cuando elegiste cada gasolinera, no los de ahora.</td></tr>`;
    const costes = est.map((e) => (e.precios[pref] ? e.precios[pref] * litros : null));
    const minCoste = Math.min(...costes.filter((x) => x != null));
    h += `<tr class="fila-total"><th>Llenar ${litros} L de ${cp.nombre}</th>${costes.map((v) => `<td class="${v != null && v === minCoste && est.length > 1 ? "mejor" : ""}">${v != null ? fmtEuros(v) + (v > minCoste ? `<small>+${fmtEuros(v - minCoste)}</small>` : "") : "--"}</td>`).join("")}</tr>`;
    // con el viaje: litros más el combustible de ir y volver desde el punto de partida
    const reales = est.map((e) => (e.precios[pref] && origen ? calc.costeReal({ precio: e.precios[pref], litros, kmIda: rutaDe(e)?.km ?? GR.distanciaKm(origen.lat, origen.lon, e.lat, e.lon) * 1.3, consumo }).total : null));
    const minReal = Math.min(...reales.filter((x) => x != null));
    if (origen) h += `<tr class="fila-total"><th>Coste real, con el viaje</th>${reales.map((v) => `<td class="${v != null && v === minReal && est.length > 1 ? "mejor" : ""}">${v != null ? fmtEuros(v) + (v > minReal ? `<small>+${fmtEuros(v - minReal)}</small>` : "") : "--"}</td>`).join("")}</tr>`;
    h += `<tr><th>Horario</th>${est.map((e) => { const ab = GR.abiertaAhora(e); return `<td class="txt">${ab === null ? "" : `<span class="abierta ${ab ? "si" : "no"}">${ab ? "Abierta ahora" : "Cerrada ahora"}</span><br>`}${esc(e.horario || "--")}</td>`; }).join("")}</tr>`;
    h += `<tr><th></th>${est.map((e) => `<td><a class="btn btn-maps btn-peq" href="${GR.urlMaps(e, origen)}" target="_blank" rel="noopener">${icono("ruta")}Cómo llegar</a></td>`).join("")}</tr>`;
    h += "</tbody></table></div>";
    cont.innerHTML = h;
  }

  /* ======================= ESTADÍSTICAS DE LA ZONA ======================= */
  async function initZona() {
    const cont = $("#zona-stats"); if (!cont) return;
    const o = GR.leer("ultimoOrigen", null);
    if (!o) { cont.innerHTML = `<div class="vacio"><h3 style="margin-top:0">Aún no hay zona</h3><p>Haz una búsqueda en el buscador para ver las estadísticas de tu zona.</p></div>`; return; }
    const radio = GR.leer("radio", 10);
    cont.innerHTML = '<div class="cargando"><div class="spinner"></div>Calculando...</div>';
    let d; try { d = await GR.datosZona(o.lat, o.lon, radio); } catch { cont.innerHTML = '<div class="vacio"><p>No se pudieron descargar los precios.</p></div>'; return; }
    const cerca = d.estaciones.filter((e) => GR.distanciaKm(o.lat, o.lon, e.lat, e.lon) <= radio);
    $("#zona-titulo").textContent = `${(o.direccionReal || o.nombre || "Tu zona").split(",").slice(0, 2).join(",")} · ${radio} km · ${cerca.length} gasolineras`;
    const filas = GR.COMBUSTIBLES.map((c) => {
      const p = cerca.map((e) => e.precios[c.id]).filter(Boolean).sort((a, b) => a - b);
      if (!p.length) return "";
      const media = p.reduce((s, x) => s + x, 0) / p.length;
      return `<tr><th>${c.nombre}</th><td class="mejor">${fmtPrecio(p[0])}</td><td>${fmtPrecio(media)}</td><td>${fmtPrecio(p[p.length - 1])}</td><td>${fmtEuros((p[p.length - 1] - p[0]) * 50)}</td><td>${p.length}</td></tr>`;
    }).join("");
    // marcas más baratas para el combustible elegido
    const c = GR.leer("combustible", "g95");
    const barras = barrasMarcas(calc.porMarca(cerca, c).slice(0, 8));
    cont.innerHTML = `<div class="tabla-scroll" role="region" aria-label="Tabla de precios" tabindex="0"><table class="tabla-cmp tabla-zona"><thead><tr><th>Combustible</th><th>Más barata</th><th>Media</th><th>Más cara</th><th>Diferencia en 50 L</th><th>Estaciones</th></tr></thead><tbody>${filas}</tbody></table></div>
      <h3 class="sub-titulo">Marcas más baratas en tu zona · ${GR.combustible(c).nombre}</h3><p class="ayuda" style="margin-bottom:12px">Precio medio por marca, en €/L. Solo cuenta las gasolineras de tu radio de búsqueda.</p>${barras || '<p class="ayuda">No hay datos para este combustible.</p>'}`;
  }

  function barrasMarcas(marcas) {
    const lo = marcas.length ? marcas[0].media : 0, hi = marcas.length ? marcas[marcas.length - 1].media : 1;
    return marcas.map((m) => `<div class="barra-marca">${GR.logoHTML(m.rotulo, "mini")}<span class="nombre">${esc(m.rotulo)} <small>${m.n} ${m.n === 1 ? "estación" : "estaciones"}</small></span><div class="pista"><div class="relleno" style="width:${hi > lo ? 25 + ((m.media - lo) / (hi - lo)) * 75 : 60}%"></div></div><b>${fmtPrecio(m.media)}</b></div>`).join("");
  }
  /* Comparación de marcas en toda España. Son 12 MB: solo se descarga si la persona lo pide. */
  function initMarcas() {
    const sel = $("#m-comb"), b = $("#m-cargar"), cont = $("#marcas-lista");
    sel.innerHTML = opcionesComb(combPref);
    let d = null;
    const pintar = () => {
      if (!d) return;
      const l = calc.porMarca(d.estaciones, sel.value, 25), todos = d.estaciones.map((e) => e.precios[sel.value]).filter(Boolean);
      if (!l.length) { cont.innerHTML = '<p class="ayuda">Ninguna marca tiene 25 estaciones o más con este combustible.</p>'; return; }
      const media = todos.reduce((s, p) => s + p, 0) / todos.length;
      cont.innerHTML = `<p class="ayuda" style="margin:14px 0">Media de España: <b>${fmtPrecio(media)} €/L</b> en ${todos.length.toLocaleString("es-ES")} gasolineras. Marcas con 25 estaciones o más, de más barata a más cara. Precios oficiales del ${esc(d.fecha.replace(/:\d\d$/, ""))}.</p>${barrasMarcas(l)}`;
    };
    b.addEventListener("click", async () => {
      b.disabled = true; cont.innerHTML = '<div class="cargando"><div class="spinner"></div>Descargando los precios de toda España (12 MB)...</div>';
      try { d = await GR.datos(); pintar(); b.classList.add("oculto"); }
      catch { cont.innerHTML = '<p class="ayuda">No se pudieron descargar los precios. Inténtalo de nuevo en unos minutos.</p>'; b.disabled = false; }
    });
    sel.addEventListener("change", pintar);
  }

  /* ======================= MIS REPOSTAJES ======================= */
  function initRepostajes() {
    const f = $("#form-repostaje"), num = (id) => parseFloat(String($("#" + id).value).replace(",", "."));
    const combAhora = () => $("#r-comb").value;
    const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const rellenarCoches = () => { const v = $("#r-coche").value; $("#r-coche").innerHTML = GR.vehiculos.todos().map((c) => `<option value="${esc(c.id)}">${esc(GR.nombreCoche(c))}</option>`).join(""); if (v) $("#r-coche").value = v; if (!$("#r-coche").value) $("#r-coche").value = GR.vehiculos.principal().id; };
    rellenarCoches();
    $("#r-comb").innerHTML = opcionesComb(combPref);
    $("#r-fecha").value = $("#r-fecha").max = local(new Date());
    const estaciones = () => { $("#r-est").innerHTML = opcionesEstaciones($("#r-est").value || GR.leer("histSel", null)); proponerPrecio(); };
    let precioTocado = false, importeTocado = false;
    // el precio oficial solo se propone si el repostaje es de hoy
    function proponerPrecio() {
      const e = estacionesConocidas().find((x) => x.id === $("#r-est").value), p = e?.precios?.[combAhora()];
      if (!precioTocado && p && $("#r-fecha").value.slice(0, 10) === GR.hoyClave()) { $("#r-precio").value = p.toFixed(3); total(); }
    }
    function total() { const l = num("r-litros"), p = num("r-precio"); if (!importeTocado && l > 0 && p > 0) $("#r-importe").value = (l * p).toFixed(2); }
    $("#r-precio").addEventListener("input", () => { precioTocado = true; total(); });
    $("#r-litros").addEventListener("input", total);
    $("#r-importe").addEventListener("input", () => { importeTocado = true; });
    ["r-est", "r-comb", "r-fecha"].forEach((id) => $("#" + id).addEventListener("change", proponerPrecio));
    $("#r-coche").addEventListener("change", () => { const v = GR.vehiculos.todos().find((x) => x.id === $("#r-coche").value); if (v?.combustible) $("#r-comb").value = v.combustible; proponerPrecio(); pintarRepostajes(); });

    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      // los mismos decimales y límites que la base de datos: si aquí vale, en la cuenta también
      const red = (n, d) => Number(n.toFixed(d)), litros = red(num("r-litros"), 2), precio = red(num("r-precio"), 3), importe = red(num("r-importe"), 2), km = parseInt($("#r-km").value) || null, fecha = new Date($("#r-fecha").value).getTime();
      const mal = (t) => GR.toast("Revisa el repostaje", t, "error");
      if (!(litros > 0 && litros <= 500)) return mal("Los litros tienen que estar entre 0 y 500.");
      if (!(precio > 0.2 && precio < 9.999)) return mal("El precio por litro no parece correcto.");
      if (importe > red(litros * precio * 1.01, 2) + 0.05) return mal("El importe no puede ser mayor que los litros por el precio.");
      if (km && (km < 0 || km > 3000000)) return mal("Los kilómetros no parecen correctos.");
      if (!(importe > 0) || Math.abs(importe - litros * precio) > Math.max(2, litros * precio * 0.25)) return mal("El importe no cuadra con los litros y el precio.");
      if (!fecha || fecha > Date.now() + 60000) return mal("La fecha no puede ser futura.");
      const coche = $("#r-coche").value, mismos = GR.repostajes.todos().filter((r) => r.vehiculoId === coche && r.km);
      if (km && mismos.some((r) => (r.fecha < fecha && r.km > km) || (r.fecha > fecha && r.km < km))) return mal("Los kilómetros no encajan con los de tus otros repostajes de este coche.");
      const e = estacionesConocidas().find((x) => x.id === $("#r-est").value), b = f.querySelector('button[type="submit"]');
      b.disabled = true;
      const mediaZona = e ? await mediaDelDia(e, combAhora(), new Date(fecha)) : null;
      b.disabled = false;
      GR.repostajes.anadir({ vehiculoId: coche, estacionId: e?.id || null, nombre: e ? `${e.rotulo} - ${e.municipio}` : "", combustible: combAhora(), fecha, litros, precio, importe, km, lleno: $("#r-lleno").checked, mediaZona });
      ["r-litros", "r-importe", "r-km"].forEach((id) => { $("#" + id).value = ""; });
      precioTocado = importeTocado = false; proponerPrecio();
      GR.toast("Repostaje guardado", mediaZona ? `Media de ${e.municipio} ese día: ${fmtPrecio(mediaZona)} €/L.` : "Sin media oficial de ese día, así que no cuenta para el ahorro.", "ok");
      pintarRepostajes();
    });
    $("#lista-repostajes").addEventListener("click", (ev) => { const b = ev.target.closest("[data-borrar]"); if (b && confirm("¿Borrar este repostaje?")) { GR.repostajes.quitar(b.dataset.borrar); pintarRepostajes(); } });
    $("#r-csv").addEventListener("click", () => {
      const c = (v) => `"${String(v ?? "").replace(/^([=+@-])/, "'$1").replace(/"/g, '""')}"`, n = (v) => (v == null ? "" : String(v).replace(".", ","));
      const filas = GR.repostajes.todos().map((r) => [new Date(r.fecha).toLocaleString("es-ES"), r.nombre, GR.combustible(r.combustible).nombre, n(r.litros), n(r.precio), n(r.importe), n(r.km), r.lleno ? "sí" : "no", n(r.mediaZona)].map(c).join(";"));
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeffFecha;Gasolinera;Combustible;Litros;Precio;Importe;Kilómetros;Lleno;Media oficial\n" + filas.join("\n")], { type: "text/csv" }));
      a.download = "litrogo-repostajes.csv"; document.body.appendChild(a); a.click(); a.remove();
    });
    GR.mejorarSelector($("#r-est")); estaciones();
    window.addEventListener("cercanascargadas", estaciones);
    window.addEventListener("nubesincronizada", () => { rellenarCoches(); pintarRepostajes(); });
    GR.cargarCercanas(); pintarRepostajes();
  }
  /** Precio medio oficial del municipio ese día (hoy: el actual). Sin dato oficial no se inventa: null. */
  async function mediaDelDia(e, comb, fecha) {
    try {
      const lista = calc.claveDia(fecha) === GR.hoyClave()
        ? (await precioDe([e])).d.estaciones.filter((x) => x.idMunicipio === e.idMunicipio && x.precios[comb]).map((x) => x.precios[comb])
        : (await GR.historicoMunicipio(fechaApi(fecha), e.idMunicipio, comb)).map((x) => x.precio);
      return lista.length ? Math.round((lista.reduce((s, p) => s + p, 0) / lista.length) * 1000) / 1000 : null;
    } catch { return null; }
  }
  function pintarRepostajes() {
    const coche = $("#r-coche").value, l = GR.repostajes.todos(), del = l.filter((r) => r.vehiculoId === coche), z = calc.resumenRepostajes(l), consumo = calc.consumoReal(del);
    const dato = (t, v, d) => `<div><span>${t}</span><b>${v}</b><small>${d}</small></div>`;
    $("#r-resumen").innerHTML = dato("Gasto total", fmtEuros(z.gasto), `${z.n} ${z.n === 1 ? "repostaje" : "repostajes"}`) + dato("Precio medio", z.precioMedio ? fmtPrecio(z.precioMedio) + " €/L" : "--", `${z.litros.toLocaleString("es-ES", { maximumFractionDigits: 0 })} litros`)
      + dato("Consumo real", consumo ? consumo.toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " L/100" : "--", consumo ? "entre depósitos llenos" : "anota los km en dos depósitos llenos")
      + dato("Ahorro", z.conMedia ? fmtEuros(z.ahorro) : "--", z.conMedia ? `frente a la media oficial, en ${z.conMedia} de ${z.n}` : "se calcula con la media oficial del día");
    const max = Math.max(...z.meses.map((m) => m.gasto), 1);
    $("#r-meses").innerHTML = z.meses.slice(0, 12).map((m) => `<div class="barra-marca mes"><span class="nombre">${new Date(m.mes + "-15").toLocaleDateString("es-ES", { month: "long", year: "numeric" })} <small>${m.n}</small></span><div class="pista"><div class="relleno" style="width:${(m.gasto / max) * 100}%"></div></div><b>${fmtEuros(m.gasto)}</b></div>`).join("") || '<p class="ayuda">Aquí verás tu gasto de cada mes.</p>';
    $("#r-csv").classList.toggle("oculto", !l.length);
    $("#lista-repostajes").innerHTML = l.length ? l.slice(0, 200).map((r) => `<div class="item">
        <span class="inicial" style="width:42px;height:42px">${icono("surtidor")}</span>
        <div><h3>${fmtEuros(r.importe)} · ${r.litros.toLocaleString("es-ES")} L</h3><p>${new Date(r.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}${r.nombre ? " · " + esc(r.nombre) : ""}</p>
        <div class="precios"><span class="pill">${GR.combustible(r.combustible).nombre} <b>${fmtPrecio(r.precio)}</b></span>${r.km ? `<span class="pill">${r.km.toLocaleString("es-ES")} km</span>` : ""}${r.mediaZona ? `<span class="pill ${r.precio <= r.mediaZona ? "ok" : "warn"}">${r.precio <= r.mediaZona ? "Ahorraste" : "De más"} ${fmtEuros(Math.abs(r.mediaZona * r.litros - r.importe))}</span>` : ""}</div></div>
        <div class="der"><button type="button" class="btn btn-fantasma btn-peq" data-borrar="${esc(r.id)}" aria-label="Borrar repostaje">${icono("papelera")}</button></div></div>`).join("")
      : `<div class="vacio"><div class="icono-grande">${icono("surtidor")}</div><h3>Aún no hay repostajes</h3><p>Apunta el primero y verás tu gasto, tu consumo real y cuánto ahorras.</p></div>`;
  }

  /* ======================= MI CUENTA ======================= */
  function initCuenta() {
    const f = $("#form-cuenta"), p = GR.perfil.leer();
    $("#p-comb").innerHTML = opcionesComb(p.combustible);
    $("#p-nombre").value = p.nombre || GR.leer("nombre", "");
    pintarPerfilEnForm(p);
    $("#p-consumo").value = p.consumo; $("#p-deposito").value = p.deposito; $("#p-radio").value = p.radio;
    const prefU = GR.leer("prefUbicacion", null);
    $("#p-ubicacion").value = prefU === "si" ? "siempre" : prefU === "no" ? "nunca" : "preguntar";
    const temaGuard = GR.leer("tema", null);
    $("#p-tema").value = temaGuard || "sistema";
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const t = $("#p-tema").value;
      if (t === "sistema") { try { localStorage.removeItem("gr_tema"); } catch {} GR.ponerTema(matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro", false); }
      else GR.ponerTema(t);
      const marca = $("#p-marca").value.trim(), modelo = $("#p-modelo").value.trim();
      const anio = parseInt($("#p-anio").value) || "";
      GR.perfil.guardar({
        nombre: $("#p-nombre").value.trim(), marca, modelo, anio: anio && anio >= 1950 && anio <= 2100 ? anio : "",
        vehiculo: GR.nombreCoche({ marca, modelo }),
        consumo: Math.min(40, Math.max(1, parseFloat($("#p-consumo").value) || 6.5)), deposito: Math.min(500, Math.max(5, parseFloat($("#p-deposito").value) || 50)),
        combustible: $("#p-comb").value, radio: Math.min(50, Math.max(2, parseInt($("#p-radio").value) || 10)), ubicacion: $("#p-ubicacion").value,
      });
      GR.toast("Guardado", "Tus preferencias se usarán en el buscador, la calculadora y el comparador.", "ok");
      pintarResumenDatos(); pintarGaraje();
    });
    $("#p-exportar").addEventListener("click", () => {
      const datosUsuario = {};
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("gr_") && k !== "gr_nubeApartado") datosUsuario[k.slice(3)] = JSON.parse(localStorage.getItem(k)); } } catch {}
      descargarJSON("litrogo-mis-datos.json", { app: "LitroGo", exportado: new Date().toISOString(), datos: datosUsuario });
    });
    $("#p-borrar").addEventListener("click", async () => {
      const conSesion = !!(GR.nube?.usuario() || GR.nube?.haySesion());
      if (!confirm(`Se borrarán de este dispositivo tus favoritos, alertas, repostajes, vehículos, opiniones y preferencias.${conSesion ? " También se cerrará la sesión; lo que ya esté en tu cuenta se conserva." : ""} No se puede deshacer. ¿Continuar?`)) return;
      if (conSesion) await GR.nube.salir({ forzar: true }).catch(() => {}); // ya lo ha confirmado: sin esto, algo sin subir dejaba la sesión y los avisos activos
      try { Object.keys(localStorage).filter((k) => k.startsWith("gr_") || k === "litrogo-sesion").forEach((k) => localStorage.removeItem(k)); } catch {}
      await GR.borrarCache();
      GR.toast("Datos borrados", "LitroGo vuelve a estar como recién instalado en este dispositivo.", "ok");
      setTimeout(() => location.reload(), 1200);
    });
    initGaraje();
    pintarResumenDatos();
    initCuentaNube();
  }
  /* ---------- Garaje ---------- */
  function initGaraje() {
    $("#v-comb").innerHTML = opcionesComb(combPref);
    $("#garaje").addEventListener("click", (ev) => {
      const u = ev.target.closest("[data-usar]"), q = ev.target.closest("[data-quitar-coche]");
      if (u) { GR.vehiculos.usar(u.dataset.usar); pintarPerfilEnForm(GR.perfil.leer()); GR.toast("Vehículo cambiado", "Los cálculos usan ahora este vehículo.", "ok"); }
      else if (q && confirm("¿Quitar este vehículo? Sus repostajes se conservan.")) GR.vehiculos.quitar(q.dataset.quitarCoche);
      else return;
      pintarGaraje();
    });
    $("#form-coche").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const marca = $("#v-marca").value.trim(), modelo = $("#v-modelo").value.trim();
      if (!marca || !modelo) return GR.toast("Faltan datos", "Escribe la marca y el modelo.", "error");
      if (GR.vehiculos.todos().length >= 10) return GR.toast("Garaje lleno", "Puedes guardar hasta 10 vehículos.", "alerta");
      GR.vehiculos.anadir({ marca, modelo, anio: "", combustible: $("#v-comb").value, consumo: Math.min(40, Math.max(1, parseFloat($("#v-consumo").value) || 6.5)), deposito: Math.min(500, Math.max(5, parseFloat($("#v-deposito").value) || 50)) });
      ev.target.reset(); ev.target.closest("details").open = false; pintarGaraje();
      GR.toast("Vehículo añadido", `${marca} ${modelo}`, "ok");
    });
    pintarGaraje();
  }
  function pintarGaraje() {
    const rep = GR.repostajes.todos();
    $("#garaje").innerHTML = GR.vehiculos.todos().map((v) => {
      const real = calc.consumoReal(rep.filter((r) => r.vehiculoId === v.id));
      return `<div class="item"><span class="inicial" style="width:42px;height:42px">${icono("coche")}</span>
        <div><h3>${esc(GR.nombreCoche(v))} ${v.principal ? '<span class="pill ok">en uso</span>' : ""}</h3><p>${GR.combustible(v.combustible).nombre} · ${String(v.consumo).replace(".", ",")} L/100 km · depósito de ${v.deposito} L${real ? ` · consumo real ${real.toLocaleString("es-ES", { maximumFractionDigits: 1 })} L/100 km` : ""}</p></div>
        <div class="der">${v.principal ? "" : `<button type="button" class="btn btn-sec btn-peq" data-usar="${esc(v.id)}">Usar</button><button type="button" class="btn btn-fantasma btn-peq" data-quitar-coche="${esc(v.id)}" aria-label="Quitar ${esc(GR.nombreCoche(v))}">${icono("papelera")}</button>`}</div></div>`;
    }).join("");
  }
  function pintarPerfilEnForm(p) {
    $("#p-nombre").value = p.nombre || GR.leer("nombre", "");
    const [m1, ...m2] = String(p.vehiculo || "").split(" ");
    $("#p-marca").value = p.marca || (p.vehiculo && p.vehiculo !== "Mi coche" ? m1 : "");
    $("#p-modelo").value = p.modelo || (p.vehiculo && p.vehiculo !== "Mi coche" ? m2.join(" ") : "");
    $("#p-anio").value = p.anio || "";
    $("#p-consumo").value = p.consumo; $("#p-deposito").value = p.deposito; $("#p-radio").value = p.radio;
    $("#p-comb").value = p.combustible;
  }

  /* ---------- Cuenta en la nube (opcional) ---------- */
  const correoValido = (c) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(c);
  const contrasenaValida = (c) => c.length >= 8 && c.length <= 72 && /[a-z]/i.test(c) && /\d/.test(c);
  function initCuentaNube() {
    const nube = GR.nube;
    const msg = (t, tipo = "") => { const el = $("#nube-msg"); el.textContent = t; el.className = "nube-msg " + tipo; };
    const msg2 = (t, tipo = "") => { const el = $("#nube-msg2"); el.textContent = t; el.className = "nube-msg " + tipo; };
    if (!nube || !nube.configurada) { $("#nube-sin-config").classList.remove("oculto"); return; }
    $("#nube-cargando").classList.remove("oculto");

    const ocupado = async (form, fn) => {
      const b = form.querySelector('button[type="submit"]'); const txt = b.textContent;
      b.disabled = true; b.textContent = "Un momento...";
      try { await fn(); } catch (err) { msg(err.message, "error"); msg2(err.message, "error"); } finally { b.disabled = false; b.textContent = txt; }
    };
    document.querySelectorAll("[data-nube-tab]").forEach((a) => a.addEventListener("click", (ev) => {
      ev.preventDefault();
      document.querySelectorAll("[data-nube-tab]").forEach((x) => x.classList.toggle("activo", x === a));
      document.querySelectorAll("[data-nube-panel]").forEach((f) => f.classList.toggle("oculto", f.dataset.nubePanel !== a.dataset.nubeTab));
      msg("");
    }));

    $("#f-entrar").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const correo = $("#e-correo").value.trim(), pass = $("#e-pass").value;
      if (!correoValido(correo)) return msg("Escribe un correo válido.", "error");
      if (!pass) return msg("Escribe tu contraseña.", "error");
      ocupado(ev.target, async () => { await nube.entrar({ correo, contrasena: pass }); $("#e-pass").value = ""; msg("Sesión iniciada. Sincronizando tus datos...", "ok"); });
    });
    $("#f-registro").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const nombre = $("#r-nombre").value.trim(), correo = $("#r-correo").value.trim(), p1 = $("#r-pass").value, p2 = $("#r-pass2").value;
      if (!correoValido(correo)) return msg("Escribe un correo válido.", "error");
      if (!contrasenaValida(p1)) return msg("La contraseña necesita al menos 8 caracteres, con letras y números.", "error");
      if (p1 !== p2) return msg("Las contraseñas no coinciden.", "error");
      if (!$("#r-acepto").checked) return msg("Para crear la cuenta tienes que aceptar la política de privacidad.", "error");
      ocupado(ev.target, async () => {
        const r = await nube.registrar({ correo, contrasena: p1, nombre });
        $("#r-pass").value = $("#r-pass2").value = "";
        msg(r.necesitaConfirmar ? `Te hemos enviado un correo a ${correo}. Pulsa el enlace para confirmar tu cuenta y después entra aquí.` : "Cuenta creada. Sincronizando tus datos...", "ok");
      });
    });
    $("#f-recuperar").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const correo = $("#o-correo").value.trim();
      if (!correoValido(correo)) return msg("Escribe un correo válido.", "error");
      ocupado(ev.target, async () => { await nube.recuperar(correo); msg(`Si existe una cuenta con ${correo}, recibirás un enlace para elegir una contraseña nueva.`, "ok"); });
    });
    $("#f-nueva").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const p1 = $("#n-pass").value, p2 = $("#n-pass2").value;
      if (!contrasenaValida(p1)) return msg2("La contraseña necesita al menos 8 caracteres, con letras y números.", "error");
      if (p1 !== p2) return msg2("Las contraseñas no coinciden.", "error");
      ocupado(ev.target, async () => { await nube.nuevaContrasena(p1); $("#f-nueva").classList.add("oculto"); $("#n-pass").value = $("#n-pass2").value = ""; GR.toast("Contraseña cambiada", "Ya puedes usarla para entrar.", "ok"); });
    });
    $("#nube-cambiar").addEventListener("click", () => { $("#f-nueva").classList.remove("oculto"); $("#n-pass").focus(); });
    $("#nube-sinc").addEventListener("click", async () => { msg2("Sincronizando..."); await nube.sincronizar(); });
    $("#nube-salir").addEventListener("click", async () => { try { await nube.salir(); } catch (err) { if (!err.pendientes) return msg2(err.message, "error"); if (!confirm(err.message + " ¿Salir de todas formas?")) return msg2("No has salido: tus datos siguen en este dispositivo.", "error"); await nube.salir({ forzar: true }); }
      GR.toast("Sesión cerrada", "Tus datos siguen en tu cuenta y se han quitado de este dispositivo.", "ok"); setTimeout(() => location.reload(), 1200); });
    $("#nube-exportar").addEventListener("click", async () => {
      try {
        descargarJSON("litrogo-mi-cuenta.json", await nube.exportar());
      } catch (err) { msg2(err.message, "error"); }
    });
    $("#nube-borrar").addEventListener("click", () => { $("#f-borrar").classList.remove("oculto"); $("#b-pass").focus(); });
    $("#b-cancelar").addEventListener("click", () => { $("#f-borrar").classList.add("oculto"); $("#b-pass").value = ""; });
    $("#f-borrar").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const p = $("#b-pass").value; if (!p) return msg2("Escribe tu contraseña para confirmar.", "error");
      ocupado(ev.target, async () => { await nube.borrarCuenta(p); $("#b-pass").value = ""; $("#f-borrar").classList.add("oculto"); GR.toast("Cuenta borrada", "Hemos eliminado tu cuenta y todos sus datos.", "ok"); setTimeout(() => location.reload(), 1500); });
    });

    const pintar = () => {
      const u = nube.usuario();
      $("#nube-cargando").classList.add("oculto");
      $("#nube-invitado").classList.toggle("oculto", !!u);
      $("#nube-conectado").classList.toggle("oculto", !u);
      if (u) {
        $("#nube-correo").textContent = u.email;
        $("#nube-avatar").textContent = (GR.perfil.leer().nombre || u.email || "?").slice(0, 1).toUpperCase();
        const t = GR.leer("nubeUltima", 0);
        $("#nube-estado").textContent = t ? `Sincronizado ${new Date(t).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Sincronizando...";
        $("#nube-plan").textContent = GR.leer("tipoCuenta", "gratuita") === "premium" ? "Premium" : "Cuenta gratuita";
      }
    };
    window.addEventListener("cambiosesion", pintar);
    window.addEventListener("nubesincronizada", (ev) => {
      pintar(); if (!$("#form-cuenta").contains(document.activeElement)) pintarPerfilEnForm(GR.perfil.leer()); pintarResumenDatos(); pintarGaraje();
      const av = ev.detail?.avisos || [];
      msg2(av.length ? av.join(" ") : "Todo sincronizado con tu cuenta.", av.length ? "error" : "ok");
    });
    const elegirContrasena = () => { $("#f-nueva").classList.remove("oculto"); $("#nube-conectado").classList.remove("oculto"); $("#f-nueva").scrollIntoView({ block: "center" }); };
    window.addEventListener("recuperarcontrasena", elegirContrasena); if (nube.porCambiar()) elegirContrasena();
    // enlace del correo caducado o ya usado: Supabase vuelve con el error en la dirección
    const vuelta = new URLSearchParams(location.hash.slice(1) || location.search);
    if (vuelta.get("error_description") || vuelta.get("error_code")) {
      msg(/expired|invalid/i.test(vuelta.get("error_code") + vuelta.get("error_description")) ? "El enlace del correo ha caducado o ya se había usado. Pide uno nuevo en \"He olvidado la contraseña\", o entra si tu cuenta ya está confirmada." : "No se pudo completar el enlace del correo. Pide uno nuevo.", "error");
      history.replaceState(null, "", location.pathname);
    }
    nube.iniciar().then((c) => { if (!c) { $("#nube-cargando").classList.add("oculto"); $("#nube-invitado").classList.remove("oculto"); msg("El servidor de cuentas no responde ahora mismo. Puedes seguir usando LitroGo sin cuenta: tus datos se guardan en este dispositivo.", "error"); } else pintar(); });
  }

  function pintarResumenDatos() {
    const n = (o) => Object.values(o).reduce((s, l) => s + l.length, 0);
    $("#p-resumen").innerHTML = [
      ["Favoritos", GR.favoritos.todos().length], ["Alertas", GR.alertas.todas().length], ["Repostajes", GR.repostajes.todos().length], ["Opiniones", n(GR.opiniones.todas())],
    ].map(([t, v]) => `<div><span>${t}</span><b>${v}</b></div>`).join("");
  }

  /* ======================= SERVICIOS DE LA GASOLINERA ======================= */
  async function pintarFicha() {
    const cont = $("#o-ficha"); if (!cont) return;
    const id = $("#o-est").value;
    if (!id) { cont.innerHTML = ""; return; }
    let e = estacionesConocidas().find((x) => x.id === id);
    let oficial = null;
    try { if (e) oficial = (await precioDe([e])).mapa.get(id); } catch {}
    if ($("#o-est").value !== id) return;
    e = oficial || e;
    if (!e) return;
    const ab = GR.abiertaAhora(e);
    const h24 = /24H/i.test(e.horario || "");
    const venta = e.tipoVenta === "P" ? "Venta al público" : e.tipoVenta === "R" ? "Venta restringida (socios o clientes)" : "";
    const margen = e.margen === "D" ? "Margen derecho de la vía" : e.margen === "I" ? "Margen izquierdo de la vía" : "";
    const servicios = [h24 && "Abierta 24 horas", venta, margen].filter(Boolean);
    const precios = GR.COMBUSTIBLES.filter((c) => e.precios[c.id]).map((c) => `<span class="pill">${c.nombre} <b>${fmtPrecio(e.precios[c.id])}</b></span>`).join("");
    cont.innerHTML = `<div class="ficha">
      <div class="ficha-cab">${GR.logoHTML(e.rotulo, "grande")}<div><h3>${esc(e.rotulo)}</h3><p>${esc(e.direccion)}, ${esc(e.municipio)}</p></div></div>
      <div class="ficha-fila">${icono("reloj")}<span><b>Horario</b>${ab === null ? "" : `<span class="abierta ${ab ? "si" : "no"}">${ab ? "Abierta ahora" : "Cerrada ahora"}</span> `}${esc(e.horario || "No publicado")}</span></div>
      <div class="ficha-fila">${icono("check")}<span><b>Servicios</b>${servicios.length ? servicios.map(esc).join(" · ") : "Sin datos"}</span></div>
      <div class="precios">${precios}</div>${oficial ? "" : '<p class="ayuda">No se han podido consultar los precios de ahora: estos son los últimos que vio este navegador.</p>'}
      <p class="ayuda">El Ministerio no publica otros servicios, como lavado, tienda o aire. Si los conoces, cuéntalo en tu opinión.</p>
      <div class="ficha-acc"><a class="btn btn-maps btn-peq" href="${GR.urlMaps(e, GR.leer("ultimoOrigen", null))}" target="_blank" rel="noopener">${icono("ruta")}Cómo llegar</a>
      <button class="btn btn-fantasma btn-peq" type="button" id="ficha-fav">${icono("estrella")}${GR.favoritos.es(e.id) ? "Guardada" : "Favorita"}</button></div>
    </div>`;
    $("#ficha-fav").onclick = () => { const on = GR.favoritos.alternar(e); $("#ficha-fav").innerHTML = icono("estrella") + (on ? "Guardada" : "Favorita"); GR.toast(on ? "Añadida a favoritos" : "Quitada de favoritos", e.rotulo, on ? "ok" : ""); };
  }

  /* ---------- Arranque según la página ---------- */
  const INIT = {
    inicio: initInicio, comparador: initComparador, ahorro: initCalculadora, cuenta: initCuenta,
    estadisticas: () => { initHistorial(); initZona(); initMarcas(); },
    repostajes: initRepostajes,
    favoritos: initFavoritos, alertas: initAlertas,
    opiniones: () => { initOpiniones(); $("#o-est").addEventListener("change", pintarFicha); pintarFicha(); },
  };
  const pagina = document.body.dataset.pagina;

  // Si llega una gasolinera por la URL que no conocemos, la buscamos en los datos oficiales
  const param = new URLSearchParams(location.search).get("estacion");
  if (param && !estacionesConocidas().some((e) => e.id === param)) {
    GR.datos().then((d) => {
      const e = d.estaciones.find((x) => x.id === param);
      if (e) { GR.extraConocidas.push(e); if (pagina === "opiniones") { refrescarOpiniones(); pintarFicha(); } }
    }).catch(() => {});
  }
  if (INIT[pagina]) INIT[pagina]();
})();
