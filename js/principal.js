/* ==========================================================
   LitroGo - página principal (buscador + mapa)
   ========================================================== */
(() => {
  const { icono, esc, fmtPrecio, fmtKm, fmtEuros } = GR;
  const $ = (s) => document.querySelector(s);

  const estado = {
    origen: null,
    combustible: GR.leer("combustible", "g95"),
    radio: GR.leer("radio", 10),
    orden: ["precio", "distancia", "real"].includes(GR.leer("orden", "precio")) ? GR.leer("orden", "precio") : "precio",
    soloAbiertas: false,
    marca: "",
    resultados: [],
    seleccionado: null,
    mostrar: 40,
    cortes: [0, 0],
    rutas: "pendiente", // pendiente | calculando | ok | error
  };


  /* ==========================================================
     MAPA: Leaflet con varios CDN de respaldo, varios proveedores
     de teselas y, como último recurso, un mapa de Google incrustado.
     ========================================================== */
  let mapa = null, capaMarcadores = null, marcadorYo = null, circulo = null, modoGoogle = false;
  const marcadores = new Map();

  /* Librerías del mapa: versión fija y firma de cada archivo. Si un CDN sirviera otra cosa, el navegador no la ejecuta. */
  const CDNS = ["https://cdn.jsdelivr.net/npm/", "https://unpkg.com/"];
  const LIBS = {
    leafletJS: ["leaflet@1.9.4/dist/leaflet.js", "sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH"],
    leafletCSS: ["leaflet@1.9.4/dist/leaflet.css", "sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H"],
    vectorialJS: ["maplibre-gl@5.24.2/dist/maplibre-gl.js", "sha384-X6kbdejl82fAIaiA17OIV7LfhWyT6rQvwuUjE6h1+vcrMM+DMjVkzy6lgHDrNksF"],
    vectorialCSS: ["maplibre-gl@5.24.2/dist/maplibre-gl.css", "sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK"],
    unionJS: ["@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js", "sha384-tXYNKOHx4T02jMP7YYCtBxPIv1B5gaA5mcVPBzqMp6d7VzWzxJgI2aWF/nJLrQdS"],
  };
  function cargarLib(cdn, [ruta, firma]) {
    return new Promise((ok, mal) => {
      const css = ruta.endsWith(".css"), el = document.createElement(css ? "link" : "script");
      if (css) { el.rel = "stylesheet"; el.href = cdn + ruta; } else el.src = cdn + ruta;
      el.integrity = firma; el.crossOrigin = "anonymous"; el.onload = ok; el.onerror = mal;
      document.head.appendChild(el);
    });
  }

  async function asegurarLeaflet() {
    for (const cdn of CDNS) {
      if (window.L?.map) return true;
      try { await Promise.all([cargarLib(cdn, LIBS.leafletCSS), cargarLib(cdn, LIBS.leafletJS)]); } catch {}
    }
    return !!window.L?.map;
  }

  /* ---------- Mapas base ----------
     Claro y Oscuro: mapas vectoriales de OpenFreeMap (gratis, sin clave, sin límites y con uso comercial permitido).
     Satélite: imágenes de Esri. Si los mapas vectoriales no cargan, se usan los de Esri.
     Último recurso: mapa de Google incrustado. No se usan los servidores de OpenStreetMap,
     que bloquean este tipo de uso. */
  const OFM = "https://tiles.openfreemap.org/styles/";
  const ATTR_OFM = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  const ATTR_ESRI = 'Mapa &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics';
  const capaEsri = (ruta, max = 19, nativo = 19) => L.tileLayer(ESRI + ruta + "/MapServer/tile/{z}/{y}/{x}", { maxZoom: max, maxNativeZoom: nativo, attribution: ATTR_ESRI });
  const VISTAS = ["Claro", "Oscuro", "Satélite"];

  let promesaVectorial = null, vectorialOk = true;
  function asegurarVectorial() {
    if (!promesaVectorial) promesaVectorial = (async () => {
      if (window.maplibregl && L.maplibreGL) return true;
      for (const cdn of CDNS) {
        try {
          if (!window.maplibregl) await Promise.all([cargarLib(cdn, LIBS.vectorialCSS), cargarLib(cdn, LIBS.vectorialJS)]);
          await cargarLib(cdn, LIBS.unionJS);
          if (window.maplibregl && L.maplibreGL) return true;
        } catch {}
      }
      return false;
    })();
    return promesaVectorial;
  }

  function crearCapa(nombre) {
    if (nombre !== "Satélite" && vectorialOk && L.maplibreGL) {
      const c = L.maplibreGL({ style: OFM + (nombre === "Oscuro" ? "dark" : "liberty"), attribution: ATTR_OFM });
      c._vectorial = true;
      return c;
    }
    if (nombre === "Oscuro") return L.layerGroup([capaEsri("Canvas/World_Dark_Gray_Base", 19, 16), capaEsri("Canvas/World_Dark_Gray_Reference", 19, 16)]);
    if (nombre === "Satélite") return L.layerGroup([capaEsri("World_Imagery"), capaEsri("Reference/World_Transportation"), capaEsri("Reference/World_Boundaries_and_Places")]);
    return capaEsri("World_Street_Map");
  }

  function vistaInicial() {
    let v = GR.leer("capaMapa", null);
    if (v === "Calles") v = "Claro"; // nombre antiguo
    return VISTAS.includes(v) ? v : GR.temaActual() === "oscuro" ? "Oscuro" : "Claro";
  }

  async function iniciarMapa() {
    const ok = await asegurarLeaflet();
    if (!ok) { activarGoogle(); return; }
    try {
      mapa = L.map("mapa", { zoomControl: true }).setView([40.2, -3.7], 6);
    } catch (err) { console.error(err); activarGoogle(); return; }
    capaMarcadores = L.layerGroup().addTo(mapa);
    vectorialOk = await asegurarVectorial();
    ponerVistaMapa(vistaInicial());
    mapa.on("baselayerchange", (ev) => { capaTeselas = ev.layer; GR.guardar("capaMapa", ev.name); vigilar(ev.layer, ev.name); });
    // el contenedor puede cambiar de tamaño (móvil, carga de fuentes...)
    const ajustar = () => mapa && mapa.invalidateSize();
    setTimeout(ajustar, 200); setTimeout(ajustar, 1000);
    window.addEventListener("resize", ajustar);
    if ("ResizeObserver" in window) new ResizeObserver(ajustar).observe($("#mapa"));
    if (estado.origen) pintarMapa();
  }

  let capaTeselas = null, controlCapas = null, turnoVista = 0;
  function ponerVistaMapa(nombre) {
    if (!mapa || modoGoogle) return;
    if (capaTeselas) mapa.removeLayer(capaTeselas);
    if (controlCapas) { controlCapas.remove(); controlCapas = null; }
    const capas = {};
    VISTAS.forEach((n) => (capas[n] = crearCapa(n)));
    capaTeselas = capas[nombre];
    capaTeselas.addTo(mapa);
    controlCapas = L.control.layers(capas, null, { position: "topright", collapsed: false }).addTo(mapa);
    vigilar(capaTeselas, nombre);
  }

  /* Comprueba que el mapa base carga de verdad; si no, pasa al siguiente proveedor */
  function vigilar(capa, nombre) {
    const turno = ++turnoVista;
    let ok = false, errores = 0;
    const fallo = () => {
      if (turno !== turnoVista || ok || modoGoogle || !mapa) return;
      if (capa._vectorial) { console.warn("Mapa vectorial no disponible; se usa Esri"); vectorialOk = false; ponerVistaMapa(nombre); }
      else if (nombre !== "Satélite" || errores) { console.warn("Mapa base no disponible; se usa el mapa de Google"); activarGoogle(); }
    };
    if (capa._vectorial) {
      const enganchar = () => {
        const gl = capa.getMaplibreMap && capa.getMaplibreMap();
        if (!gl) return setTimeout(enganchar, 100);
        if (gl.loaded && gl.loaded()) ok = true;
        gl.on("load", () => { ok = true; });
        gl.on("error", (e) => { errores++; if (!ok && errores >= 3) fallo(); });
      };
      enganchar();
    } else {
      const contar = (l) => (l.eachLayer ? l.eachLayer(contar) : (l.on("tileload", () => { ok = true; }), l.on("tileerror", () => { errores++; if (!ok && errores >= 6) fallo(); })));
      contar(capa);
    }
    setTimeout(fallo, 9000);
  }

  /* Respaldo: mapa de Google incrustado (no necesita clave) */
  function activarGoogle() {
    if (modoGoogle) return;
    modoGoogle = true;
    if (mapa) { try { mapa.remove(); } catch {} mapa = null; }
    $("#mapa").innerHTML = '<iframe id="mapa-google" title="Mapa" loading="lazy" referrerpolicy="no-referrer-when-downgrade" style="border:0;width:100%;height:100%"></iframe>';
    $(".leyenda").classList.add("oculto");
    centrarGoogle();
  }
  function centrarGoogle(e) {
    const f = $("#mapa-google"); if (!f) return;
    const p = e || visibles()[0] || estado.origen;
    f.src = p ? `https://maps.google.com/maps?q=${p.lat},${p.lon}&z=${e ? 16 : 13}&hl=es&output=embed` : "https://maps.google.com/maps?q=España&z=6&hl=es&output=embed";
  }

  window.addEventListener("cambiotema", (ev) => {
    if (!mapa || modoGoogle) return;
    if (!GR.leer("capaMapa", null)) ponerVistaMapa(ev.detail === "oscuro" ? "Oscuro" : "Claro");
    if (circulo) circulo.setStyle({ color: GR.colorTema("--acento") });
  });

  /* ---------- Vista lista / mapa en pantallas pequeñas ---------- */
  const esMovil = () => matchMedia("(max-width: 1050px)").matches;
  function ponerVista(v) {
    document.querySelector(".zona-resultados").classList.toggle("ver-mapa", v === "mapa");
    document.querySelectorAll("[data-vista]").forEach((b) => b.classList.toggle("activo", b.dataset.vista === v));
    if (v === "mapa" && mapa) setTimeout(() => mapa.invalidateSize(), 60);
  }
  document.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => ponerVista(b.dataset.vista)));

  function nivel(p) { return p <= estado.cortes[0] ? "barato" : p <= estado.cortes[1] ? "medio" : "caro"; }

  function pintarMapa(ajustarVista = true) {
    if (modoGoogle) { centrarGoogle(); return; }
    if (!mapa) return;
    const conGlobo = marcadores.get(estado.seleccionado)?.isPopupOpen(); // si se repinta con un globo abierto, se vuelve a abrir
    capaMarcadores.clearLayers(); marcadores.clear();
    if (marcadorYo) marcadorYo.remove();
    if (circulo) circulo.remove();
    if (!estado.origen) return;
    const o = estado.origen;
    marcadorYo = L.marker([o.lat, o.lon], {
      draggable: true, zIndexOffset: 2000, title: "Tu punto de búsqueda",
      icon: L.divIcon({ className: "", html: '<div class="yo"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
    }).bindTooltip("Tu punto de búsqueda. Arrástralo si no está bien situado.").addTo(mapa);
    marcadorYo.on("dragend", () => {
      const p = marcadorYo.getLatLng(); olvidarUbicacion();
      buscarDesde({ lat: p.lat, lon: p.lng, nombre: "Punto elegido en el mapa", exacto: true }, true);
    });
    circulo = L.circle([o.lat, o.lon], { radius: estado.radio * 1000, color: GR.colorTema("--acento") || "#00b86b", weight: 1.5, opacity: 0.6, fillOpacity: 0.04, dashArray: "6 6", interactive: false }).addTo(mapa);

    visibles().slice(0, 300).forEach((e) => {
      const m = L.marker([e.lat, e.lon], {
        title: `${e.rotulo}, ${fmtPrecio(e.precio)} €/L`, alt: `${e.rotulo}, ${fmtPrecio(e.precio)} €/L`, riseOnHover: true,
        icon: L.divIcon({ className: "contenedor-marcador", html: `<span class="marcador ${nivel(e.precio)} ${estado.seleccionado === e.id ? "sel" : ""}" data-id="${e.id}">${fmtPrecio(e.precio)}</span>`, iconSize: [0, 0] }),
      });
      m.on("click", () => seleccionar(e.id, false));
      m.bindPopup(() => popupHTML(e), { maxWidth: 260 });
      m.addTo(capaMarcadores);
      marcadores.set(e.id, m);
    });
    if (conGlobo && !ajustarVista) marcadores.get(estado.seleccionado)?.openPopup();
    if (!ajustarVista) return;
    if (visibles().length) {
      const b = L.latLngBounds(visibles().slice(0, 25).map((e) => [e.lat, e.lon]).concat([[o.lat, o.lon]]));
      mapa.fitBounds(b, { padding: [50, 50], maxZoom: 15 });
    } else mapa.setView([o.lat, o.lon], 12);
  }

  const textoDistancia = (e) => e.ruta
    ? `${fmtKm(e.ruta.km)} · ${Math.max(1, Math.round(e.ruta.min))} min en coche`
    : `${fmtKm(e.distancia)} en línea recta`;

  function popupHTML(e) {
    return `<div class="pop"><h3 class="pop-marca">${GR.logoHTML(e.rotulo, "mini")}${esc(e.rotulo)}</h3><p>${esc(e.direccion)}, ${esc(e.municipio)}<br>${textoDistancia(e)}</p>
      <div class="precio ${nivel(e.precio)}">${fmtPrecio(e.precio)} <small>€/L</small></div>
      <a class="btn btn-maps btn-peq" href="${GR.urlMaps(e, estado.origen)}" target="_blank" rel="noopener">${icono("ruta")}Abrir en Google Maps</a></div>`;
  }

  /* ---------- Combustibles y filtros ---------- */
  function pintarChips() {
    $("#chips-combustible").innerHTML = GR.COMBUSTIBLES.map(
      (c) => `<button type="button" class="chip ${c.id === estado.combustible ? "activo" : ""}" aria-pressed="${c.id === estado.combustible}" data-c="${c.id}">${c.nombre}</button>`
    ).join("");
  }
  $("#chips-combustible").addEventListener("click", (ev) => {
    const b = ev.target.closest(".chip"); if (!b) return;
    estado.combustible = b.dataset.c; GR.guardar("combustible", estado.combustible);
    pintarChips(); if (estado.origen) calcular();
  });

  const radioIn = $("#radio");
  radioIn.value = estado.radio; $("#radio-val").textContent = estado.radio + " km";
  radioIn.addEventListener("input", () => { $("#radio-val").textContent = radioIn.value + " km"; });
  radioIn.addEventListener("change", () => { estado.radio = +radioIn.value; GR.guardar("radio", estado.radio); if (estado.origen) calcular(); });

  function pintarOrden() { document.querySelectorAll(".orden button").forEach((x) => { const si = x.dataset.orden === estado.orden; x.classList.toggle("activo", si); x.setAttribute("aria-pressed", si); }); }
  document.querySelectorAll(".orden button").forEach((b) =>
    b.addEventListener("click", () => { estado.orden = b.dataset.orden; GR.guardar("orden", estado.orden); pintarOrden(); ordenar(); pintarLista(); })
  );
  $("#f-abiertas").addEventListener("change", (ev) => { estado.soloAbiertas = ev.target.checked; estado.mostrar = 40; pintarLista(); pintarMapa(false); });
  $("#f-marca").addEventListener("change", (ev) => { estado.marca = ev.target.value; estado.mostrar = 40; pintarLista(); pintarMapa(false); });
  function pintarMarcas() {
    const n = new Map();
    estado.resultados.forEach((e) => { const k = e.rotulo.toUpperCase(); n.set(k, (n.get(k) || 0) + 1); });
    if (estado.marca && !n.has(estado.marca)) estado.marca = "";
    $("#f-marca").innerHTML = '<option value="">Todas las marcas</option>' + [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([m, c]) => `<option value="${esc(m)}" ${m === estado.marca ? "selected" : ""}>${esc(m)} (${c})</option>`).join("");
  }
  /* Las de venta restringida (cooperativas, flotas) se enseñan marcadas, pero no cuentan como "la más
     barata" ni en la media: la mayoría de la gente no puede repostar en ellas. */
  const publicas = (l) => { const p = l.filter((e) => e.tipoVenta !== "R"); return p.length ? p : l; };
  /** Resultados después de aplicar los filtros de marca y horario. */
  const visibles = () => estado.resultados.filter((e) => (!estado.marca || e.rotulo.toUpperCase() === estado.marca) && (!estado.soloAbiertas || GR.abiertaAhora(e) === true));

  /* ---------- Datos ---------- */
  async function buscarDesde(origen, mantenerVista = false) {
    estado.origen = origen;
    GR.guardar("ultimoOrigen", { ...origen, provisional: undefined });
    pintarOrigen();
    if (!origen.direccionReal && (origen.nombre === "Tu ubicación" || origen.nombre === "Punto elegido en el mapa")) {
      GR.direccionDe(origen.lat, origen.lon).then((d) => { if (d && estado.origen === origen) { origen.direccionReal = d; pintarOrigen(); GR.guardar("ultimoOrigen", { ...origen, provisional: undefined }); } });
    }
    if (!mantenerVista) $("#lista").innerHTML = '<div class="esqueleto"></div><div class="esqueleto"></div><div class="esqueleto"></div>';
    $("#cuenta").textContent = "Descargando precios oficiales...";
    await calcular(mantenerVista);
  }
  // precios nuevos descargados en segundo plano: se repinta sin mover el mapa
  window.addEventListener("datosactualizados", () => { if (estado.origen) calcular(true); });

  function pintarFallo(err) {
    const fuera = err.message === "FUERA_DE_ESPANA";
    estado.resultados = []; estado.faltan = []; pintarFaltan(); pintarStats([]); pintarMapa();
    $("#lista").innerHTML = `<div class="vacio"><div class="icono-grande">${icono("info")}</div><h3>${fuera ? "Ese punto está fuera de España" : "No se pudieron descargar los precios"}</h3>
      <p>${fuera ? "LitroGo usa los precios oficiales de España. Escribe una dirección española para ver sus gasolineras." : "El servicio del Ministerio no responde ahora mismo o no tienes conexión. No enseñamos precios antiguos como si fueran de ahora: inténtalo de nuevo en unos minutos. Si estás fuera de la Unión Europea, el Ministerio no admite la conexión."}</p>
      ${fuera ? "" : '<p style="margin-top:14px"><button class="btn btn-sec btn-peq" id="reintentar" type="button">Reintentar</button></p>'}</div>`;
    $("#cuenta").textContent = fuera ? "Sin resultados" : "Error al cargar";
    const b = $("#reintentar"); if (b) b.onclick = () => buscarDesde(estado.origen);
  }

  function pintarOrigen() {
    const o = estado.origen, el = $("#origen-txt");
    if (!o) { el.classList.add("oculto"); return; }
    const nombre = o.direccionReal || (o.nombre || "").split(",").slice(0, 3).join(",");
    let h = `${icono("pin")}<span>Buscando desde <b>${esc(nombre)}</b>`;
    if (o.provisional) h += ` <em class="impreciso">(aproximada, afinando tu ubicación...)</em>`;
    else if (o.porIP) h += ` <em class="impreciso">(aproximada por tu conexión a internet)</em>`;
    else if (o.precision && o.precision > 300) h += ` <em class="impreciso">(ubicación aproximada, ±${fmtKm(o.precision / 1000)})</em>`;
    h += `. Si no es correcto, arrastra el punto azul del mapa o escribe tu dirección.</span>`;
    el.innerHTML = h; el.classList.remove("oculto");
  }

  let turnoRutas = 0, turnoCalculo = 0, origenRutas = "";
  async function calcular(mantenerVista = false) {
    const turno = ++turnoCalculo, o = estado.origen, c = estado.combustible, radio = estado.radio;
    let dat;
    try { dat = await GR.datosZona(o.lat, o.lon, radio, { parcial: true }); }
    catch (err) { console.warn("Precios:", err.message); if (turno === turnoCalculo) pintarFallo(err); return; }
    if (turno !== turnoCalculo) return; // mientras tanto se ha elegido otro punto, combustible o radio
    const lista = [];
    for (const e of dat.estaciones) {
      const p = e.precios[c]; if (!p) continue;
      const dist = GR.distanciaKm(o.lat, o.lon, e.lat, e.lon);
      if (dist <= radio) lista.push({ ...e, precio: p, distancia: dist, ruta: null });
    }
    // las rutas ya calculadas solo valen si el punto de partida es el mismo
    if (mantenerVista && origenRutas === o.lat + "," + o.lon) { const antes = new Map(estado.resultados.map((e) => [e.id, e.ruta])); lista.forEach((e) => { e.ruta = antes.get(e.id) || null; }); }
    if (!mantenerVista) estado.mostrar = 40;
    estado.resultados = lista; estado.faltan = dat.faltan;
    const precios = publicas(lista).map((e) => e.precio).sort((a, b) => a - b);
    estado.cortes = [precios[Math.floor(precios.length / 3)] ?? 0, precios[Math.floor((precios.length * 2) / 3)] ?? 0];
    estado.media = precios.length ? precios.reduce((s, p) => s + p, 0) / precios.length : null;
    ordenar(); pintarMarcas(); pintarStats(precios); pintarLista(); pintarMapa(!mantenerVista); guardarResumen(precios);
    calcularRutas(precios);
  }

  /* Distancias reales por carretera para las gasolineras que se muestran */
  async function calcularRutas(precios) {
    const turno = ++turnoRutas, o = estado.origen;
    const r = estado.resultados;
    if (!r.length) { estado.rutas = "pendiente"; pintarEstadoRutas(); return; }
    const cercanas = [...r].sort((a, b) => a.distancia - b.distancia).slice(0, 120);
    const baratas = [...r].sort((a, b) => a.precio - b.precio).slice(0, 60);
    const objetivo = [...new Map([...cercanas, ...baratas].map((e) => [e.id, e])).values()];
    estado.rutas = "calculando"; pintarEstadoRutas();
    try {
      const res = await GR.distanciasCarretera(o, objetivo);
      if (turno !== turnoRutas) return;
      objetivo.forEach((e, i) => { if (res[i]) { e.ruta = res[i]; } });
      origenRutas = o.lat + "," + o.lon;
      estado.rutas = "ok";
    } catch (err) {
      console.warn("Distancias por carretera no disponibles:", err);
      if (turno !== turnoRutas) return;
      estado.rutas = "error";
    }
    ordenar(); pintarStats(precios); pintarLista(); pintarEstadoRutas(); guardarResumen(precios);
    if (vigia !== null) refrescarRadar();
    if (!modoGoogle) pintarMapa(false);
  }
  function pintarEstadoRutas() {
    const el = $("#rutas-estado");
    const txt = {
      calculando: '<span class="spinner peq"></span>Calculando distancias por carretera...',
      ok: `${icono("ruta")}Distancias y tiempos reales por carretera (${GR.fuenteDistancias()})`,
      error: `${icono("info")}No se pudo calcular la ruta por carretera; se muestran distancias en línea recta`,
    }[estado.rutas];
    el.innerHTML = txt || ""; el.className = "rutas-estado " + estado.rutas;
  }

  const kmDe = (e) => (e.ruta ? e.ruta.km : e.distancia * 1.3); // sin ruta, estimamos que la carretera es un 30% más larga
  /* Coste real: llenar el depósito del vehículo principal más el combustible de ir y volver */
  const coste = (e) => { const p = GR.perfil.leer(); return GR.calc.costeReal({ precio: e.precio, litros: p.deposito, kmIda: kmDe(e), consumo: p.consumo }); };
  function ordenar() {
    const r = estado.resultados;
    if (estado.orden === "precio") r.sort((a, b) => a.precio - b.precio || kmDe(a) - kmDe(b));
    else if (estado.orden === "real") { const m = new Map(r.map((e) => [e, coste(e).total])); r.sort((a, b) => m.get(a) - m.get(b)); }
    else r.sort((a, b) => kmDe(a) - kmDe(b));
  }

  function guardarResumen(precios) {
    if (!precios.length) return;
    const barata = publicas(estado.resultados).reduce((m, e) => (e.precio < m.precio || (e.precio === m.precio && kmDe(e) < kmDe(m)) ? e : m));
    GR.guardar("ultimaBusqueda", {
      combustible: estado.combustible, barata: precios[0], media: estado.media, cara: precios[precios.length - 1],
      estacionBarata: barata.rotulo + " - " + barata.municipio, distanciaBarata: kmDe(barata),
      lat: estado.origen.lat, lon: estado.origen.lon, nombre: estado.origen.direccionReal || estado.origen.nombre, radio: estado.radio, fecha: Date.now(),
    });
    const recientes = [...estado.resultados].sort((a, b) => kmDe(a) - kmDe(b)).slice(0, 25)
      .map(GR.resumenEstacion);
    GR.guardar("recientes", recientes);
  }

  /* ---------- Pintado ---------- */
  function pintarStats(precios) {
    const r = publicas(estado.resultados);
    if (!r.length) { ["barata", "media", "cerca", "ahorro"].forEach((k) => { $("#st-" + k).textContent = "--"; $(`#st-${k}-d`).textContent = ""; }); return; }
    const barata = r.reduce((m, e) => (e.precio < m.precio || (e.precio === m.precio && kmDe(e) < kmDe(m)) ? e : m));
    const cerca = r.reduce((m, e) => (kmDe(e) < kmDe(m) ? e : m));
    $("#st-barata").innerHTML = `${fmtPrecio(barata.precio)} <small>€/L</small>`;
    $("#st-barata-d").textContent = `${barata.rotulo} · ${fmtKm(barata.ruta ? barata.ruta.km : barata.distancia)}`;
    $("#st-media").innerHTML = `${fmtPrecio(estado.media)} <small>€/L</small>`;
    $("#st-media-d").textContent = `${r.length} gasolineras en ${estado.radio} km`;
    $("#st-cerca").innerHTML = cerca.ruta ? `${fmtKm(cerca.ruta.km)} <small>${Math.max(1, Math.round(cerca.ruta.min))} min</small>` : fmtKm(cerca.distancia);
    $("#st-cerca-d").textContent = `${cerca.rotulo} · ${fmtPrecio(cerca.precio)} €/L`;
    // lo que se ahorra de verdad: la opción de menor coste real frente a llenar al precio medio, sin desviarse
    const litros = GR.perfil.leer().deposito, mejor = r.reduce((m, e) => (coste(e).total < coste(m).total ? e : m));
    $("#st-ahorro").textContent = fmtEuros(Math.max(0, estado.media * litros - coste(mejor).total));
    $("#st-ahorro-d").textContent = `En ${mejor.rotulo}, llenando ${litros} L y contando el viaje`;
  }

  function tarjetaHTML(e, i) {
    const dif = e.precio - estado.media;
    const difTxt = Math.abs(dif) < 0.0005 ? "En la media" : `${dif < 0 ? "-" : "+"}${fmtPrecio(Math.abs(dif))} € vs media`;
    const fav = GR.favoritos.es(e.id);
    const nota = GR.opiniones.media(e.id);
    const etiqueta = i === 0 ? { precio: "La más barata", distancia: "La más cercana", real: "La que menos cuesta" }[estado.orden] : "";
    const ab = GR.abiertaAhora(e), k = coste(e);
    return `<article class="tarjeta ${estado.seleccionado === e.id ? "sel" : ""}" data-id="${e.id}" style="--i:${Math.min(i % 40, 10)}">
      ${etiqueta ? `<span class="insignia">${etiqueta}</span>` : ""}
      <div>
        <div class="marca">${GR.logoHTML(e.rotulo)}${esc(e.rotulo)}</div>
        <div class="dir">${esc(e.direccion)}, ${esc(e.municipio)}</div>
        <div class="meta">
          <span class="${e.ruta ? "dist-ruta" : ""}">${icono(e.ruta ? "ruta" : "pin")}${textoDistancia(e)}</span>
          ${ab === null ? "" : `<span class="abierta ${ab ? "si" : "no"}">${ab ? "Abierta ahora" : "Cerrada ahora"}</span>`}
          ${e.tipoVenta === "R" ? '<span class="abierta no">Solo socios o clientes</span>' : ""}
          <span title="${esc(e.horario)}">${icono("reloj")}${esc(e.horario.length > 26 ? e.horario.slice(0, 26) + "..." : e.horario || "Sin horario")}</span>
          ${nota ? `<span>${GR.estrellasHTML(nota)} ${nota.toFixed(1).replace(".", ",")}</span>` : ""}
        </div>
      </div>
      <div class="precio-caja">
        <div class="precio ${nivel(e.precio)}">${fmtPrecio(e.precio)}<small> €/L</small></div>
        <div class="coste-real" title="Llenar el depósito de tu vehículo más el combustible de ir y volver">${fmtEuros(k.total)} con el viaje</div>
        <div class="dif ${dif < -0.0005 ? "neg" : dif > 0.0005 ? "pos" : ""}">${difTxt}</div>
      </div>
      <div class="acciones">
        <a class="btn btn-maps btn-peq" href="${GR.urlMaps(e, estado.origen)}" target="_blank" rel="noopener" data-stop>${icono("ruta")}Cómo llegar</a>
        <a class="btn btn-fantasma btn-peq" href="opiniones.html?estacion=${encodeURIComponent(e.id)}" aria-label="Opiniones de ${esc(e.rotulo)}" data-stop>${icono("chat")}Opiniones</a>
        <button type="button" class="btn btn-fantasma btn-peq btn-comp ${GR.comparar.tiene(e.id) ? "on" : ""}" data-comp="${e.id}" data-stop>${icono("comparar")}${GR.comparar.tiene(e.id) ? "En comparador" : "Comparar"}</button>
        <button type="button" class="btn btn-fantasma btn-peq btn-fav ${fav ? "on" : ""}" data-fav="${e.id}" data-stop>${icono("estrella")}${fav ? "Guardada" : "Favorita"}</button>
      </div>
    </article>`;
  }

  /* Si ha fallado alguna provincia vecina se dice: la lista puede no estar completa */
  function pintarFaltan() {
    document.getElementById("aviso-provincias")?.remove();
    const n = estado.faltan?.length; if (!n) return;
    const el = document.createElement("div"); el.id = "aviso-provincias"; el.className = "aviso-datos aviso-lista"; el.setAttribute("role", "status");
    el.innerHTML = `${icono("info")}<span>No se han podido descargar los precios de ${n === 1 ? "una provincia vecina" : n + " provincias vecinas"}: puede faltar alguna gasolinera, quizá más barata. <button type="button" class="enlace">Reintentar</button></span>`;
    el.querySelector("button").onclick = () => calcular(true);
    $("#lista").before(el);
  }

  function pintarLista() {
    pintarFaltan();
    const r = visibles(), l = $("#lista"), todos = estado.resultados.length;
    $("#cuenta").textContent = `${r.length}${r.length !== todos ? ` de ${todos}` : ""} ${todos === 1 ? "gasolinera" : "gasolineras"} · ${GR.combustible(estado.combustible).nombre}`;
    if (!r.length && todos) {
      l.innerHTML = `<div class="vacio"><div class="icono-grande">${icono("buscar")}</div><h3>Ninguna coincide con los filtros</h3><p>Hay ${todos} gasolineras en la zona, pero ninguna cumple la marca o el horario elegidos.</p><p style="margin-top:14px"><button class="btn btn-primario btn-peq" id="quitar-filtros" type="button">Quitar filtros</button></p></div>`;
      $("#quitar-filtros").onclick = () => { estado.marca = ""; estado.soloAbiertas = false; $("#f-abiertas").checked = false; $("#f-marca").value = ""; pintarLista(); pintarMapa(false); };
      return;
    }
    if (!r.length) {
      l.innerHTML = `<div class="vacio"><div class="icono-grande">${icono("buscar")}</div><h3>No hay gasolineras en ${estado.radio} km</h3>
        <p>Prueba a ampliar el radio de búsqueda o a cambiar de combustible.</p>
        ${estado.radio < 50 ? `<p style="margin-top:14px"><button class="btn btn-primario btn-peq" id="ampliar" type="button">Ampliar a ${Math.min(50, estado.radio * 2)} km</button></p>` : ""}</div>`;
      if ($("#ampliar")) $("#ampliar").onclick = () => { estado.radio = Math.min(50, estado.radio * 2); radioIn.value = estado.radio; $("#radio-val").textContent = estado.radio + " km"; GR.guardar("radio", estado.radio); calcular(); };
      return;
    }
    let h = r.slice(0, estado.mostrar).map(tarjetaHTML).join("");
    if (r.length > estado.mostrar) h += `<button class="btn btn-sec" id="ver-mas">Ver ${Math.min(40, r.length - estado.mostrar)} más</button>`;
    l.innerHTML = h;
    const vm = $("#ver-mas"); if (vm) vm.onclick = () => { estado.mostrar += 40; pintarLista(); };
  }

  $("#lista").addEventListener("click", (ev) => {
    const comp = ev.target.closest("[data-comp]");
    if (comp) {
      const e = estado.resultados.find((x) => x.id === comp.dataset.comp);
      const r = GR.comparar.alternar(e);
      if (r === null) { GR.toast("Comparador lleno", "Puedes comparar hasta 4 gasolineras. Quita alguna en el comparador.", "alerta"); return; }
      comp.classList.toggle("on", r);
      comp.innerHTML = icono("comparar") + (r ? "En comparador" : "Comparar");
      const n = GR.comparar.todas().length;
      GR.toast(r ? "Añadida al comparador" : "Quitada del comparador", `${n} de 4 gasolineras. Ábrelo en el menú: Comparador.`, r ? "ok" : "");
      return;
    }
    const fav = ev.target.closest("[data-fav]");
    if (fav) {
      const e = estado.resultados.find((x) => x.id === fav.dataset.fav);
      const on = GR.favoritos.alternar(e);
      fav.classList.toggle("on", on);
      fav.innerHTML = icono("estrella") + (on ? "Guardada" : "Favorita");
      GR.toast(on ? "Añadida a favoritos" : "Quitada de favoritos", e.rotulo + ", " + e.municipio, on ? "ok" : "");
      return;
    }
    if (ev.target.closest("[data-stop]")) return;
    const t = ev.target.closest(".tarjeta"); if (!t) return;
    if (esMovil()) ponerVista("mapa");
    seleccionar(t.dataset.id, true);
  });

  function seleccionar(id, desdeLista) {
    estado.seleccionado = id;
    document.querySelectorAll(".tarjeta").forEach((t) => t.classList.toggle("sel", t.dataset.id === id));
    document.querySelectorAll(".marcador").forEach((m) => m.classList.toggle("sel", m.dataset.id === id));
    if (modoGoogle) { centrarGoogle(estado.resultados.find((e) => e.id === id)); return; }
    const m = marcadores.get(id);
    if (m && desdeLista && mapa) { mapa.flyTo(m.getLatLng(), Math.max(mapa.getZoom(), 15), { duration: 0.6 }); setTimeout(() => { if (estado.seleccionado === id) marcadores.get(id)?.openPopup(); }, 650); } // el de ese momento: puede haberse repintado
    if (!desdeLista) {
      let t = document.querySelector(`.tarjeta[data-id="${CSS.escape(id)}"]`);
      if (!t) { const idx = visibles().findIndex((e) => e.id === id); if (idx >= 0) { estado.mostrar = idx + 10; pintarLista(); t = document.querySelector(`.tarjeta[data-id="${CSS.escape(id)}"]`); } }
      if (t) t.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  /* ---------- Ubicación y dirección ---------- */
  let turnoUbicacion = 0;
  const botonUbicacion = (buscando) => { const b = $("#btn-ubicacion"); b.disabled = buscando; b.lastChild.textContent = buscando ? " Localizando..." : " Mi ubicación"; };
  /** La persona ha elegido otro punto: la posición o la dirección que estuviera en camino ya no vale. */
  const olvidarUbicacion = () => { botonUbicacion(false); return ++turnoUbicacion; };
  function avisarImprecisa(p) {
    if (p.bloqueada) GR.toast("Ubicación bloqueada en el navegador", "Te situamos de forma aproximada por tu conexión a internet. Para usar la exacta, pulsa el icono que hay a la izquierda de la dirección de la página, permite la ubicación y recarga.", "alerta", 12000);
    else if (p.porIP) GR.toast("Ubicación aproximada", "Tu navegador no nos ha dado la ubicación exacta, así que te situamos por tu conexión a internet. Escribe tu dirección o arrastra el punto azul del mapa para afinar.", "alerta", 9000);
    else if (p.precision > 1500) GR.toast("Ubicación aproximada", `Tu navegador solo sabe dónde estás con un margen de ${fmtKm(p.precision / 1000)}. Para distancias exactas escribe tu dirección o arrastra el punto azul del mapa.`, "alerta", 9000);
  }
  async function usarUbicacion(forzar = false) {
    const turno = ++turnoUbicacion; botonUbicacion(true);
    // Si el navegador tarda, se empieza con la posición aproximada y, cuando llega la buena, se actualiza sola
    const alMejorar = (mejor) => {
      const o = estado.origen;
      if (turno !== turnoUbicacion || !o || !o.provisional) return; // la persona ya ha elegido otro punto
      if (mejor && !mejor.porIP) { avisarImprecisa(mejor); buscarDesde({ ...mejor, nombre: "Tu ubicación" }); return; }
      delete o.provisional; pintarOrigen(); avisarImprecisa(o);
    };
    let p;
    try {
      p = await GR.pedirUbicacion({ forzar: forzar === true, alMejorar });
    } catch (err) {
      if (turno !== turnoUbicacion) return;
      botonUbicacion(false);
      GR.toast("No pudimos obtener tu ubicación", err.message + " Mientras tanto, puedes escribir tu dirección.", "error", 12000);
      $("#direccion").focus();
      return;
    }
    if (turno !== turnoUbicacion) return; // ha escrito una dirección o ha encendido el radar mientras tanto
    botonUbicacion(false);
    GR.guardar("prefUbicacion", "si");
    $("#direccion").value = "";
    if (!p.provisional) avisarImprecisa(p);
    await buscarDesde({ ...p, nombre: "Tu ubicación" });
  }
  $("#btn-ubicacion").addEventListener("click", () => { pararRadar(); usarUbicacion(true); });

  /* ---------- Radar: sigue tu posición y recalcula al moverte ----------
     Se recalcula cuando te has movido más de 400 m y han pasado al menos 15 segundos. */
  let vigia = null, ultimoRadar = null, esperaRadar = null, bloqueoPantalla = null;
  const btnRadar = $("#btn-radar");
  function pintarRadar(txt) {
    const on = vigia !== null;
    btnRadar.setAttribute("aria-pressed", on); btnRadar.classList.toggle("activo", on);
    $("#radar-txt").textContent = on ? "Parar radar" : "Activar radar";
    const c = $("#radar-info"); c.classList.toggle("oculto", !on); if (on) c.innerHTML = txt || '<span class="spinner peq"></span> Esperando tu posición...';
  }
  function pararRadar(aviso) {
    if (vigia === null) return;
    navigator.geolocation.clearWatch(vigia); clearTimeout(esperaRadar); vigia = null; ultimoRadar = null;
    try { bloqueoPantalla?.release(); } catch {} bloqueoPantalla = null;
    pintarRadar();
    if (aviso) GR.toast("Radar parado", aviso, "alerta", 9000);
  }
  async function pasoRadar(p) {
    if (p.coords.accuracy > 1000) return; // posición demasiado imprecisa para seguirte
    const o = { lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy, nombre: "Tu ubicación" };
    clearTimeout(esperaRadar);
    if (ultimoRadar) {
      if (GR.distanciaKm(o.lat, o.lon, ultimoRadar.lat, ultimoRadar.lon) < 0.4) return;
      const falta = 15000 - (Date.now() - ultimoRadar.t); // como mucho una búsqueda cada 15 s, sin perder la última posición
      if (falta > 0) { esperaRadar = setTimeout(() => pasoRadar(p), falta); return; }
    }
    ultimoRadar = { ...o, t: Date.now() };
    await buscarDesde(o, true);
    if (vigia === null) return;
    if (mapa) mapa.setView([o.lat, o.lon], Math.max(mapa.getZoom(), 13));
    refrescarRadar();
  }
  function refrescarRadar() {
    const o = estado.origen;
    const l = publicas(visibles()), mejor = l.length ? l.reduce((m, e) => (coste(e).total < coste(m).total ? e : m)) : null;
    pintarRadar(mejor ? `${icono("mira")}<span>La que menos te cuesta ahora: <b>${esc(mejor.rotulo)}</b>, ${fmtPrecio(mejor.precio)} €/L a ${fmtKm(mejor.ruta ? mejor.ruta.km : mejor.distancia)}. <a href="${GR.urlMaps(mejor, o)}" target="_blank" rel="noopener">Cómo llegar</a></span>` : "No hay gasolineras en el radio elegido.");
  }
  btnRadar.addEventListener("click", async () => {
    if (vigia !== null) return pararRadar();
    if (!navigator.geolocation) return GR.toast("Radar no disponible", "Tu navegador no permite obtener la ubicación.", "error");
    olvidarUbicacion();
    vigia = navigator.geolocation.watchPosition(pasoRadar, (e) => { if (e.code === 1) pararRadar("El navegador tiene bloqueada la ubicación para esta web. Permítela y vuelve a activar el radar."); }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    pintarRadar();
    const este = vigia;
    try {
      const b = await navigator.wakeLock?.request("screen");
      if (vigia === este) bloqueoPantalla = b; else b?.release(); // se ha parado antes de que el navegador contestara
    } catch {}
  });
  window.addEventListener("pagehide", () => pararRadar());

  let temporizador = null, sugeridas = [];
  const sug = $("#sugerencias");
  $("#direccion").addEventListener("input", (ev) => {
    clearTimeout(temporizador);
    const q = ev.target.value.trim();
    if (q.length < 3) { sug.classList.add("oculto"); return; }
    temporizador = setTimeout(async () => {
      try {
        const l = await GR.sugerirDirecciones(q);
        if ($("#direccion").value.trim() !== q) return; // se ha seguido escribiendo
        sugeridas = l;
        if (!sugeridas.length) { sug.classList.add("oculto"); return; }
        sug.innerHTML = sugeridas.map((s, i) => `<button type="button" data-i="${i}">${esc(s.nombre)}</button>`).join("");
        sug.classList.remove("oculto");
      } catch { sug.classList.add("oculto"); }
    }, 450);
  });
  sug.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    const s = sugeridas[+b.dataset.i];
    pararRadar(); olvidarUbicacion();
    $("#direccion").value = s.nombre.split(",").slice(0, 3).join(",");
    sug.classList.add("oculto");
    buscarDesde({ ...s, exacto: true });
  });
  document.addEventListener("click", (ev) => { if (!ev.target.closest(".campo-dir")) sug.classList.add("oculto"); });
  // teclado: flechas para recorrer las sugerencias y Escape para cerrarlas
  $(".campo-dir").addEventListener("keydown", (ev) => {
    if (sug.classList.contains("oculto")) return;
    const ops = [...sug.querySelectorAll("button")], i = ops.indexOf(document.activeElement);
    if (ev.key === "ArrowDown") { ev.preventDefault(); (ops[i + 1] || ops[0]).focus(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); (i > 0 ? ops[i - 1] : $("#direccion")).focus(); }
    else if (ev.key === "Escape") { sug.classList.add("oculto"); $("#direccion").focus(); }
  });

  $("#form-buscar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    sug.classList.add("oculto");
    const q = $("#direccion").value.trim();
    if (!q) { if (estado.origen) calcular(); else usarUbicacion(); return; }
    pararRadar(); const turno = olvidarUbicacion();
    try {
      const r = await GR.geocodificar(q); if (turno !== turnoUbicacion) return;
      if (!r.length) { GR.toast("Dirección no encontrada", "Prueba con otra dirección, ciudad o código postal.", "error"); return; }
      buscarDesde({ ...r[0], exacto: true });
    } catch { if (turno === turnoUbicacion) GR.toast("Error de búsqueda", "No se pudo localizar la dirección. Revisa tu conexión.", "error"); }
  });

  /* ---------- Ventana de ubicación ---------- */
  function preguntarUbicacion() {
    const pref = GR.leer("prefUbicacion", null);
    if (pref === "si") { usarUbicacion(); return; }
    if (pref === "no") {
      const u = GR.leer("ultimoOrigen", null);
      if (u) { $("#direccion").value = (u.direccionReal || u.nombre || "").split(",").slice(0, 3).join(","); buscarDesde(u); }
      return;
    }
    GR.abrirModal($("#modal-ubicacion"), $("#modal-si"));
    $("#modal-si").onclick = () => { GR.cerrarModal(); GR.guardar("prefUbicacion", "si"); usarUbicacion(); };
    $("#modal-no").onclick = () => { GR.cerrarModal(); GR.guardar("prefUbicacion", "no"); $("#direccion").focus(); };
  }

  /* ---------- Inicio ---------- */
  pintarChips(); pintarOrden();
  iniciarMapa();
  const params = new URLSearchParams(location.search);
  if (params.get("vista") === "mapa" && esMovil()) ponerVista("mapa");
  if (params.get("ubicacion") === "1") usarUbicacion(true);
  else if (params.get("q")) {
    $("#direccion").value = params.get("q");
    $("#form-buscar").requestSubmit();
  } else preguntarUbicacion();
  if (params.has("q") || params.has("ubicacion")) history.replaceState(null, "", location.pathname); // la dirección buscada no se queda en el historial
})();
