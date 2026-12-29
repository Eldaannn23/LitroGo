/* ==========================================================
   LitroGo - cuentas de usuario y sincronización con Supabase
   ----------------------------------------------------------
   - La cuenta es opcional: sin ella todo funciona como siempre,
     con los datos guardados en este navegador.
   - Con sesión iniciada, el perfil, el vehículo, los favoritos,
     las alertas y las opiniones se guardan en la base de datos
     y se recuperan desde cualquier dispositivo.
   - Solo se usa la clave PÚBLICA (js/config.js). La seguridad la
     ponen las reglas RLS de la base de datos.
   ========================================================== */
(() => {
  const cfg = window.LITROGO_CONFIG || {};
  const URL_OK = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.SUPABASE_URL || "");
  const CLAVE = String(cfg.SUPABASE_PUBLISHABLE_KEY || "");
  const ES_SECRETA = /^sb_secret_/.test(CLAVE) || /service_role/.test(atobSeguro(CLAVE.split(".")[1] || ""));
  if (ES_SECRETA) console.error("LitroGo: js/config.js contiene una clave SECRETA. Bórrala y usa la Publishable key.");
  const configurada = URL_OK && CLAVE.length > 20 && !ES_SECRETA;

  function atobSeguro(s) { try { return atob(s.replace(/-/g, "+").replace(/_/g, "/")); } catch { return ""; } }

  // Los identificadores de combustible del navegador y de la base de datos
  const A_NUBE = { dieselp: "diesel_premium" };
  const DE_NUBE = { diesel_premium: "dieselp" };
  const combNube = (c) => A_NUBE[c] || c;
  const combLocal = (c) => DE_NUBE[c] || c;

  let cliente = null, promesa = null, usuario = null, sincronizando = null, silencioso = false, porCambiar = false;
  const SESION = "litrogo-sesion";
  /* Se apunta además de avisar: si la librería ya estaba en la caché, el aviso puede salir antes de que la página escuche */
  const pedirContrasena = () => { porCambiar = true; emitir("recuperarcontrasena", {}); };
  const emitir = (nombre, detalle) => window.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));

  /* Versión fija y con firma: si el CDN sirviera otro archivo, el navegador no lo ejecuta */
  const SDK = { version: "2.121.0", firma: "sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p" };
  function cargarScript(src) {
    return new Promise((ok, mal) => { const s = document.createElement("script"); s.src = src; s.integrity = SDK.firma; s.crossOrigin = "anonymous"; s.onload = ok; s.onerror = mal; document.head.appendChild(s); });
  }
  const conLimite = (p, ms) => Promise.race([p, new Promise((_, mal) => setTimeout(() => mal(new Error("El servidor de cuentas no responde.")), ms))]);

  async function iniciar() {
    if (!configurada) return null;
    if (promesa) return promesa;
    promesa = (async () => {
      const recuperando = /type=recovery/.test(location.hash);
      if (!window.supabase?.createClient) {
        for (const cdn of ["https://cdn.jsdelivr.net/npm/", "https://unpkg.com/"]) {
          try { await cargarScript(`${cdn}@supabase/supabase-js@${SDK.version}/dist/umd/supabase.js`); if (window.supabase?.createClient) break; } catch {}
        }
      }
      if (!window.supabase?.createClient) throw new Error("No se pudo cargar la librería de Supabase.");
      cliente = window.supabase.createClient(cfg.SUPABASE_URL.replace(/\/$/, ""), CLAVE, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: SESION },
      });
      // el aviso de sesión se escucha ANTES de leerla: así no se pierde el de recuperar la contraseña
      cliente.auth.onAuthStateChange((evento, sesion) => {
        const antes = usuario?.id;
        usuario = sesion?.user || null;
        // fuera de este aviso, porque la librería mantiene un bloqueo mientras lo entrega
        setTimeout(() => {
          emitir("cambiosesion", { evento, usuario });
          if (evento === "PASSWORD_RECOVERY") pedirContrasena();
          if (evento === "SIGNED_IN" && usuario && antes !== usuario.id) sincronizar();
        }, 0);
      });
      const { data } = await conLimite(cliente.auth.getSession(), 10000);
      usuario = data?.session?.user || null;
      emitir("cambiosesion", { evento: "INICIAL", usuario });
      if (recuperando && usuario) pedirContrasena();
      push.renovar().catch((err) => console.warn("Avisos:", err.message));
      // al abrir cualquier página con sesión, se traen los datos de la nube (como mucho cada 2 minutos)
      if (usuario && Date.now() - GR.leer("nubeUltima", 0) > 120000) sincronizar();
      return cliente;
    })().catch((err) => { console.warn("LitroGo nube:", err.message); promesa = null; emitir("cambiosesion", { evento: "ERROR", usuario: null }); return null; });
    return promesa;
  }

  /* ---------- Mensajes de error comprensibles ---------- */
  const sinRed = (error) => /Failed to fetch|NetworkError|network|Load failed|no responde/i.test(String(error?.message || error || ""));
  function mensaje(error) {
    const m = String(error?.message || error || "");
    const c = String(error?.code || "");
    if (/Invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
    if (/Email not confirmed/i.test(m)) return "Todavía no has confirmado tu correo. Revisa tu bandeja de entrada (y la de spam).";
    if (/already registered|already been registered/i.test(m)) return "Ya existe una cuenta con ese correo. Prueba a entrar o a recuperar la contraseña.";
    if (c === "same_password") return "La contraseña nueva tiene que ser distinta de la anterior.";
    if (/Password should be|weak|pwned|leaked/i.test(m)) return "Esa contraseña no es segura. Usa al menos 8 caracteres con letras y números, que no hayas usado en otros sitios.";
    if (c === "over_email_send_rate_limit" || /email rate limit/i.test(m)) return "Se ha alcanzado el límite de correos de LitroGo por ahora (el servidor solo envía unos pocos por hora). Si ya pulsaste antes, revisa tu correo y la carpeta de spam: puede que la cuenta ya esté creada. Si no, vuelve a probar en un rato.";
    const seg = m.match(/after (\d+) seconds?/i);
    if (seg) return `Por seguridad, espera ${seg[1]} segundos antes de volver a intentarlo.`;
    if (/rate limit|too many/i.test(m)) return "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.";
    if (/LIMITE_PLAN/.test(m)) return "Has llegado al límite de tu cuenta gratuita. Se ha guardado en este dispositivo.";
    if (/DEMASIADAS_OPINIONES/.test(m)) return "Has publicado muchas opiniones hoy. Vuelve a intentarlo mañana.";
    if (c === "23505") return "Ya estaba guardado en tu cuenta.";
    if (c === "23503") return "Esta gasolinera aún no está en la base de datos; se guardará en tu cuenta en cuanto se importen los precios.";
    if (c === "23514") return "Algún dato no es válido. Revísalo e inténtalo de nuevo.";
    if (/REPORTE_PROPIO/.test(m)) return "No puedes reportar tu propia opinión.";
    if (/DEMASIADOS_REPORTES/.test(m)) return "Has enviado muchos reportes hoy. Vuelve a intentarlo mañana.";
    if (sinRed(error)) return "El servidor de cuentas no responde ahora mismo. Lo que guardes se queda en este dispositivo y se subirá cuando vuelva.";
    return "No se pudo completar. " + (m ? "(" + m.slice(0, 120) + ")" : "");
  }

  /* ---------- Cuenta ---------- */
  const urlVuelta = () => (location.protocol.startsWith("http") ? location.href.replace(/[^/]*([?#].*)?$/, "cuenta.html") : undefined);

  async function registrar({ correo, contrasena, nombre }) {
    const c = await iniciar(); if (!c) throw new Error("La cuenta no está configurada.");
    const { data, error } = await c.auth.signUp({
      email: correo, password: contrasena,
      options: { data: { nombre: String(nombre || "").slice(0, 60) }, emailRedirectTo: urlVuelta() },
    });
    if (error) throw new Error(mensaje(error));
    return { necesitaConfirmar: !data.session };
  }
  async function entrar({ correo, contrasena }) {
    const c = await iniciar(); if (!c) throw new Error("La cuenta no está configurada.");
    const { error } = await c.auth.signInWithPassword({ email: correo, password: contrasena });
    if (error) throw new Error(mensaje(error));
  }
  /** Lo que solo está en este dispositivo y se perdería al limpiarlo. */
  function sinSubir() {
    const n = (l, f) => l.filter(f).length;
    return n(GR.favoritos.todos(), (x) => !x.subido) + n(GR.alertas.todas(), (x) => !x.nubeId) + n(GR.repostajes.todos(), (x) => !x.subido) + n(GR.vehiculos.todos(), (x) => !x.subido && x.marca) + cola.leer().length;
  }
  async function salir({ forzar = false } = {}) {
    const c = await iniciar();
    if (c && usuario) {
      await sincronizar();                                   // lo que quedara pendiente se sube antes de borrarlo de aquí
      const n = sinSubir();
      if (n && !forzar) { const e = new Error(`Hay ${n === 1 ? "un dato que no se ha podido" : n + " datos que no se han podido"} guardar en tu cuenta. Si sales ahora se perderá.`); e.pendientes = n; throw e; }
      try { await push.desactivar(); } catch {}
      await c.auth.signOut({ scope: "local" });
    }
    usuario = null;
    limpiarDispositivo();
    emitir("cambiosesion", { evento: "SIGNED_OUT", usuario: null });
  }
  /* Los datos de la cuenta no se quedan en un dispositivo que puede ser compartido */
  function limpiarDispositivo() {
    ["favoritos", "alertas", "opiniones", "perfil", "nombre", "historial", "vehiculos", "repostajes", "nubeUltima", "nubeBorrar", "nubePerfil", "nubePerfilVisto", "tipoCuenta",
      "nubeFusion", "nubePendientes", "nubePush", "ultimoOrigen", "ultimaPosicion", "posicionIP", "ultimaBusqueda", "recientes", "calc", "nubeVehiculos", "comparar", "histSel"].forEach((k) => { try { localStorage.removeItem("gr_" + k); } catch {} });
    try { localStorage.removeItem(SESION); } catch {}
  }
  async function recuperar(correo) {
    const c = await iniciar(); if (!c) throw new Error("La cuenta no está configurada.");
    const { error } = await c.auth.resetPasswordForEmail(correo, { redirectTo: urlVuelta() });
    if (error) throw new Error(mensaje(error));
  }
  async function nuevaContrasena(contrasena) {
    const c = await iniciar(); if (!c) throw new Error("La cuenta no está configurada.");
    const { error } = await c.auth.updateUser({ password: contrasena });
    if (error) throw new Error(mensaje(error));
    porCambiar = false;
  }
  async function exportar() {
    const c = await iniciar(); const { data, error } = await c.rpc("exportar_mis_datos"); if (error) throw new Error(mensaje(error)); return data;
  }
  /** Pide la contraseña otra vez: una sesión olvidada abierta no basta para borrar la cuenta. */
  async function borrarCuenta(contrasena) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Vuelve a entrar en tu cuenta.");
    const r = await c.auth.signInWithPassword({ email: usuario.email, password: contrasena });
    if (r.error) throw new Error(/Invalid login/i.test(r.error.message) ? "La contraseña no es correcta." : mensaje(r.error));
    const { error } = await c.rpc("borrar_mi_cuenta"); if (error) throw new Error(mensaje(error));
    try { await push.desactivar(); } catch {}
    try { await c.auth.signOut({ scope: "local" }); } catch {}
    usuario = null; limpiarDispositivo();
    emitir("cambiosesion", { evento: "SIGNED_OUT", usuario: null });
  }

  /* ---------- Conversión entre el navegador y la base de datos ---------- */
  const alertaANube = (a) => a.tipo === "zona"
    ? { tipo: "zona", lat: a.lat, lon: a.lon, radio_km: a.radio, nombre_zona: (a.zona || "").slice(0, 120), combustible_id: combNube(a.combustible), precio_objetivo: a.objetivo }
    : { tipo: "gasolinera", gasolinera_id: a.estacionId, combustible_id: combNube(a.combustible), precio_objetivo: a.objetivo };
  const alertaALocal = (r) => ({
    id: "n" + r.id.slice(0, 8), nubeId: r.id, creada: Date.parse(r.creado_en) || Date.now(), ultimoAviso: null,
    combustible: combLocal(r.combustible_id), objetivo: Number(r.precio_objetivo),
    ...(r.tipo === "zona"
      ? { tipo: "zona", lat: r.lat, lon: r.lon, radio: Number(r.radio_km), zona: r.nombre_zona || "Tu zona" }
      : { tipo: "estacion", estacionId: r.gasolinera_id, nombre: r.gasolinera_id }),
  });

  async function fichasGasolineras(c, ids) {
    if (!ids.length) return new Map();
    if (ids.length > 90) { // la API devuelve 1.000 filas como mucho, y cada gasolinera tiene hasta 10 precios
      const m = new Map(); for (let i = 0; i < ids.length; i += 90) (await fichasGasolineras(c, ids.slice(i, i + 90))).forEach((e, id) => m.set(id, e));
      return m;
    }
    const [g, p] = await Promise.all([
      c.from("gasolineras").select("id, rotulo, direccion, municipio, id_municipio, lat, lon, horario").in("id", ids),
      c.from("precios_actuales").select("gasolinera_id, combustible_id, precio").in("gasolinera_id", ids)
        .gt("fecha_ministerio", new Date(Date.now() - 24 * 3600000).toISOString()), // si la importación se para, mejor sin precio que con uno viejo
    ]);
    const m = new Map();
    (g.data || []).forEach((e) => m.set(e.id, { id: e.id, rotulo: e.rotulo, direccion: e.direccion, municipio: e.municipio, idMunicipio: e.id_municipio, lat: e.lat, lon: e.lon, horario: e.horario, precios: {} }));
    (p.data || []).forEach((x) => { const e = m.get(x.gasolinera_id); if (e) e.precios[combLocal(x.combustible_id)] = Number(x.precio); });
    return m;
  }

  const vehiculoANube = (v) => ({
    marca: (v.marca || "Mi coche").slice(0, 40), modelo: (v.modelo || "Sin modelo").slice(0, 60), anio: v.anio ? Number(v.anio) : null,
    combustible_id: combNube(v.combustible || "g95"), consumo_medio: v.consumo || null, deposito_litros: v.deposito || null,
  });
  const vehiculoALocal = (r) => ({ id: r.id, marca: r.marca === "Mi coche" ? "" : r.marca, modelo: r.modelo === "Sin modelo" ? "" : r.modelo, anio: r.anio || "",
    combustible: combLocal(r.combustible_id), consumo: Number(r.consumo_medio) || 6.5, deposito: Number(r.deposito_litros) || 50, principal: r.principal, subido: true });
  const repostajeANube = (r, vehs) => ({
    id: r.id, vehiculo_id: vehs.has(r.vehiculoId) ? r.vehiculoId : null, gasolinera_id: r.estacionId || null, combustible_id: combNube(r.combustible), fecha: new Date(r.fecha).toISOString(),
    litros: r.litros, precio_litro: r.precio, importe_total: r.importe, kilometros: r.km || null, deposito_lleno: !!r.lleno, precio_medio_zona: r.mediaZona || null,
  });
  const repostajeALocal = (r) => ({ id: r.id, vehiculoId: r.vehiculo_id, estacionId: r.gasolinera_id, combustible: combLocal(r.combustible_id), fecha: Date.parse(r.fecha), litros: Number(r.litros),
    precio: Number(r.precio_litro), importe: Number(r.importe_total), km: r.kilometros, lleno: r.deposito_lleno, mediaZona: r.precio_medio_zona ? Number(r.precio_medio_zona) : null, subido: true });

  /* ---------- Sincronización ----------
     Cada dato local lleva una marca cuando ya está en la cuenta ("subido", o "nubeId" en las
     alertas). En cada sincronización:
       1. se borran de la cuenta los borrados pendientes (hechos sin conexión),
       2. se sube lo que no lleva marca,
       3. lo marcado que ya no está en la cuenta se borró en otro dispositivo: se quita,
       4. lo que está en la cuenta y no aquí se añade.
     Lo que no se puede subir (por ejemplo, por el límite de la cuenta) se queda en este
     dispositivo: nunca se pierde.                                                      */
  const comprobar = (r) => { if (r.error && sinRed(r.error)) throw r.error; return r; };
  const cola = {
    leer: () => GR.leer("nubeBorrar", []),
    poner(t, c, v) { GR.guardar("nubeBorrar", [...cola.leer().filter((x) => !(x.t === t && x.v === v)), { t, c, v }]); },
    quitar(t, v) { GR.guardar("nubeBorrar", cola.leer().filter((x) => !(x.t === t && x.v === v))); },
  };
  async function borrarPendientes(c) {
    for (const x of cola.leer()) { const r = comprobar(await c.from(x.t).delete().eq(x.c, x.v)); if (!r.error) cola.quitar(x.t, x.v); }
  }
  const enSilencio = (fn) => { silencioso = true; try { fn(); } finally { silencioso = false; } };
  const mismaAlerta = (a, r) => { const n = alertaANube(a); return n.tipo === r.tipo && n.combustible_id === r.combustible_id && Math.abs(n.precio_objetivo - r.precio_objetivo) < 0.0005 &&
    (n.tipo === "gasolinera" ? n.gasolinera_id === r.gasolinera_id : Math.abs(n.lat - r.lat) < 0.001 && Math.abs(n.lon - r.lon) < 0.001 && Number(n.radio_km) === Number(r.radio_km)); };

  async function sincPerfil(c, uid, avisos) {
    const { data: perf, error } = comprobar(await c.from("perfiles").select("nombre, preferencias, tipo_cuenta, actualizado_en").eq("id", uid).maybeSingle());
    if (error || !perf) { avisos.push(mensaje(error || "Perfil no encontrado")); return; }
    GR.guardar("tipoCuenta", perf.tipo_cuenta);
    const local = GR.perfil.leer(), pref = perf.preferencias || {}, vacio = !Object.keys(pref).length;
    if (GR.leer("nubePerfil", false) || vacio) {                      // cambios locales sin subir, o cuenta recién creada
      await subirPerfil(c, uid, { ...local, nombre: local.nombre || perf.nombre });
      if (!local.nombre && perf.nombre) enSilencio(() => GR.perfil.guardar({ ...local, nombre: perf.nombre }));
    } else if (GR.leer("nubePerfilVisto", null) !== perf.actualizado_en) { // ha cambiado en otro dispositivo
      enSilencio(() => {
        GR.perfil.guardar({ ...local, nombre: perf.nombre || local.nombre, combustible: GR.combustible(pref.combustible).id, radio: Math.min(50, Math.max(2, Number(pref.radio) || local.radio)),
          ubicacion: ["preguntar", "siempre", "nunca"].includes(pref.ubicacion) ? pref.ubicacion : local.ubicacion });
        if (["claro", "oscuro"].includes(pref.tema) && pref.tema !== GR.temaActual()) GR.ponerTema(pref.tema);
      });
      GR.guardar("nubePerfilVisto", perf.actualizado_en);
    }
  }
  async function subirPerfil(c, uid, p) {
    const r = comprobar(await c.from("perfiles").update({ nombre: String(p.nombre || "").slice(0, 60), preferencias: { combustible: p.combustible, radio: p.radio, ubicacion: p.ubicacion, tema: GR.leer("tema", null) } })
      .eq("id", uid).select("actualizado_en").maybeSingle());
    if (r.error) throw r.error;
    GR.guardar("nubePerfilVisto", r.data?.actualizado_en || null); GR.guardar("nubePerfil", false);
  }

  async function sincVehiculos(c, avisos) {
    let { data: nube, error } = comprobar(await c.from("vehiculos").select("*"));
    if (error) { avisos.push(mensaje(error)); return; }
    const locales = GR.vehiculos.todos(), enNube = new Map(nube.map((v) => [v.id, v])), cambioId = new Map();
    let hayPrincipal = nube.some((v) => v.principal);
    const editado = GR.leer("nubeVehiculos", false);
    for (const v of locales) {
      const igual = !v.subido && nube.find((n) => { const x = vehiculoALocal(n); return x.marca === (v.marca || "") && x.modelo === (v.modelo || ""); });
      if (igual) { cambioId.set(v.id, igual.id); continue; }
      if (v.subido && enNube.has(v.id)) {                              // editado aquí sin conexión
        if (editado) { const r = comprobar(await c.from("vehiculos").update(vehiculoANube(v)).eq("id", v.id)); if (!r.error) enNube.set(v.id, { ...enNube.get(v.id), ...vehiculoANube(v) }); }
        continue;
      }
      if (v.subido || (hayPrincipal && !v.marca)) continue;            // borrado en otro sitio, o el vehículo de ejemplo
      const fila = { ...vehiculoANube(v), id: v.id, principal: v.principal && !hayPrincipal };
      const r = comprobar(await c.from("vehiculos").insert(fila));
      if (r.error) avisos.push(mensaje(r.error)); else { enNube.set(v.id, fila); hayPrincipal = hayPrincipal || fila.principal; }
    }
    if (editado) await marcarPrincipal(c, locales.find((v) => v.principal)?.id, enNube);
    GR.guardar("nubeVehiculos", false);
    // sin esperas desde aquí: lo que la persona haya cambiado mientras tanto no se pisa
    const ahora = GR.vehiculos.todos(), subidos = [...enNube.values()].map(vehiculoALocal);
    const soloAqui = ahora.filter((v) => !v.subido && !cambioId.has(v.id) && !enNube.has(v.id) && v.marca);
    let lista = [...subidos, ...soloAqui.map((v) => ({ ...v, principal: v.principal && !subidos.some((x) => x.principal) }))];
    if (!lista.length) lista = ahora;
    if (!lista.some((v) => v.principal)) lista[0].principal = true;
    GR.vehiculos.guardar(lista);
    if (cambioId.size) GR.repostajes.guardar(GR.repostajes.todos().map((r) => (cambioId.has(r.vehiculoId) ? { ...r, vehiculoId: cambioId.get(r.vehiculoId) } : r)));
    const p = lista.find((v) => v.principal), combustible = GR.perfil.leer().combustible;
    enSilencio(() => GR.perfil.guardar({ ...GR.perfil.leer(), marca: p.marca, modelo: p.modelo, anio: p.anio, consumo: p.consumo, deposito: p.deposito, vehiculo: GR.nombreCoche(p), combustible: editado ? combustible : p.combustible || combustible }));
  }
  async function marcarPrincipal(c, id, enNube) {
    if (!id || !enNube.has(id) || enNube.get(id).principal) return;
    comprobar(await c.from("vehiculos").update({ principal: false }).eq("principal", true)); // solo puede haber uno
    comprobar(await c.from("vehiculos").update({ principal: true }).eq("id", id));
    enNube.forEach((v, k) => enNube.set(k, { ...v, principal: k === id }));
  }

  async function sincFavoritos(c, avisos) {
    const { data, error } = comprobar(await c.from("favoritos").select("gasolinera_id"));
    if (error) { avisos.push(mensaje(error)); return; }
    const enNube = new Set(data.map((f) => f.gasolinera_id));
    for (const f of GR.favoritos.todos().filter((f) => !f.subido && !enNube.has(f.id))) {
      const r = comprobar(await c.from("favoritos").insert({ gasolinera_id: f.id }));
      if (!r.error || r.error.code === "23505") enNube.add(f.id); else avisos.push(mensaje(r.error));
    }
    const borrados = new Set(cola.leer().filter((x) => x.t === "favoritos").map((x) => x.v));
    const fichas = await fichasGasolineras(c, [...enNube].filter((id) => !GR.favoritos.es(id)));
    const actuales = GR.favoritos.todos().filter((f) => enNube.has(f.id) || !f.subido).map((f) => (enNube.has(f.id) ? { ...f, subido: true } : f));
    fichas.forEach((e, id) => { if (!borrados.has(id) && !actuales.some((f) => f.id === id)) actuales.push({ ...e, añadido: Date.now(), subido: true }); });
    GR.guardar("favoritos", actuales);
  }

  async function sincAlertas(c, avisos) {
    const { data, error } = comprobar(await c.from("alertas").select("*").neq("estado", "cumplida"));
    if (error) { avisos.push(mensaje(error)); return; }
    const enNube = new Map(data.map((r) => [r.id, r])), nuevos = new Map();
    for (const a of GR.alertas.todas().filter((a) => !a.nubeId)) {
      const igual = data.find((r) => mismaAlerta(a, r) && ![...nuevos.values()].includes(r.id));
      if (igual) { nuevos.set(a.id, igual.id); continue; }
      const r = comprobar(await c.from("alertas").insert(alertaANube(a)).select("id").single());
      if (r.error) avisos.push(mensaje(r.error)); else { nuevos.set(a.id, r.data.id); enNube.set(r.data.id, null); }
    }
    const fichas = await fichasGasolineras(c, [...new Set(data.filter((r) => r.gasolinera_id).map((r) => r.gasolinera_id))]);
    const borradas = new Set(cola.leer().filter((x) => x.t === "alertas").map((x) => x.v));
    const lista = GR.alertas.todas().map((a) => (nuevos.has(a.id) ? { ...a, nubeId: nuevos.get(a.id) } : a)).filter((a) => !a.nubeId || enNube.has(a.nubeId));
    enNube.forEach((r, id) => {
      if (!r || borradas.has(id)) return;
      const local = lista.find((a) => a.nubeId === id), e = fichas.get(r.gasolinera_id);
      if (local) local.objetivo = Number(r.precio_objetivo);
      else lista.push({ ...alertaALocal(r), ...(e ? { nombre: `${e.rotulo} - ${e.municipio}`, lat: e.lat, lon: e.lon } : {}) });
    });
    GR.alertas.guardar(lista);
  }

  async function sincRepostajes(c, avisos) {
    const { data, error } = comprobar(await c.from("repostajes").select("*").order("fecha", { ascending: false }).limit(1000));
    if (error) { avisos.push(mensaje(error)); return; }
    const enNube = new Map(data.map((r) => [r.id, r])), vehs = new Set(GR.vehiculos.todos().filter((v) => v.subido).map((v) => v.id));
    for (const r of GR.repostajes.todos().filter((r) => !r.subido && !enNube.has(r.id))) {
      let x = comprobar(await c.from("repostajes").insert(repostajeANube(r, vehs)));
      if (x.error?.code === "23503") x = comprobar(await c.from("repostajes").insert({ ...repostajeANube(r, vehs), gasolinera_id: null })); // gasolinera que aún no está en la base
      if (x.error) avisos.push(mensaje(x.error)); else enNube.set(r.id, null);
    }
    const fichas = await fichasGasolineras(c, [...new Set(data.map((r) => r.gasolinera_id).filter(Boolean))].slice(0, 200));
    const borrados = new Set(cola.leer().filter((x) => x.t === "repostajes").map((x) => x.v));
    const lista = GR.repostajes.todos().filter((r) => !r.subido || enNube.has(r.id) || data.length === 1000).map((r) => (enNube.has(r.id) ? { ...r, subido: true } : r));
    enNube.forEach((r, id) => { if (r && !borrados.has(id) && !lista.some((x) => x.id === id)) { const e = fichas.get(r.gasolinera_id); lista.push({ ...repostajeALocal(r), nombre: e ? `${e.rotulo} - ${e.municipio}` : "" }); } });
    GR.repostajes.guardar(lista.sort((a, b) => b.fecha - a.fecha));
  }

  async function sincOpiniones(c, avisos) {
    for (const [gid, [o]] of Object.entries(GR.opiniones.todas())) {
      if (!o || o.nube) continue;
      const r = comprobar(await c.from("opiniones").insert({ gasolinera_id: gid, valoracion: o.nota, comentario: o.texto }));
      if (r.error && r.error.code !== "23505") { avisos.push(mensaje(r.error)); continue; }
      const t = GR.opiniones.todas(); if (t[gid]?.[0]) { t[gid][0].nube = true; GR.guardar("opiniones", t); }
    }
  }

  /* Todo lo que escribe en la cuenta va en fila, de uno en uno: dos subidas a la vez veían el mismo dato
     "sin subir" y lo mandaban dos veces. Si una se queda colgada, a los 30 s se pasa a la siguiente. */
  let fila = Promise.resolve();
  function enFila(fn) {
    const r = fila.then(fn);
    fila = Promise.race([r.catch(() => {}), new Promise((ok) => setTimeout(ok, 30000))]);
    return r;
  }
  function sincronizar() {
    if (!usuario) return Promise.resolve(null);
    if (sincronizando) return sincronizando;
    sincronizando = enFila(async () => {
      const avisos = [];
      try {
        const c = await iniciar(); if (!c || !usuario) return null;
        const uid = usuario.id;
        await borrarPendientes(c);
        await sincPerfil(c, uid, avisos);
        await sincVehiculos(c, avisos);
        await sincFavoritos(c, avisos);
        await sincAlertas(c, avisos);
        await sincRepostajes(c, avisos);
        await sincOpiniones(c, avisos);
        GR.guardar("nubeUltima", Date.now());
        const unicos = [...new Set(avisos)];
        emitir("nubesincronizada", { avisos: unicos });
        return { avisos: unicos };
      } catch (err) {
        console.warn("LitroGo sincronizar:", err?.message || err);
        emitir("nubesincronizada", { avisos: [mensaje(err)], error: true });
        return { avisos: [mensaje(err)], error: true };
      } finally { sincronizando = null; }
    });
    return sincronizando;
  }

  /* ---------- Guardar en la nube cada cambio (si hay sesión) ----------
     Si falla, el dato sigue aquí sin la marca de subido y se sube en la próxima sincronización. */
  const avisar = (err, titulo = "Guardado solo en este dispositivo") => GR.toast(titulo, mensaje(err), "alerta", 7000);
  async function enNube(fn) {
    if (!usuario || silencioso) return;
    try { await enFila(async () => { const c = await iniciar(); if (c && usuario) await fn(c); }); } catch (err) { avisar(err); }
  }
  const marcar = (almacen, id, cambios) => almacen.guardar(almacen.todos().map((x) => (x.id === id ? { ...x, ...cambios } : x)));
  function borrarDeNube(tabla, columna, valor) {
    if (!usuario || silencioso) return;
    cola.poner(tabla, columna, valor);
    enNube(async (c) => { const r = await c.from(tabla).delete().eq(columna, valor); if (r.error) avisar(r.error, "Se borrará de tu cuenta más tarde"); else cola.quitar(tabla, valor); });
  }
  function envolver() {
    const f = GR.favoritos, al = GR.alertas, pf = GR.perfil, ve = GR.vehiculos, re = GR.repostajes;
    const alternar = f.alternar, quitarF = f.quitar;
    f.alternar = (e) => {
      const on = alternar(e);
      if (!on) { borrarDeNube("favoritos", "gasolinera_id", e.id); return on; }
      cola.quitar("favoritos", e.id);
      enNube(async (c) => {
        const r = await c.from("favoritos").insert({ gasolinera_id: e.id });
        if (r.error && r.error.code !== "23505") return avisar(r.error);
        GR.guardar("favoritos", f.todos().map((x) => (x.id === e.id ? { ...x, subido: true } : x)));
      });
      return on;
    };
    f.quitar = (id) => { quitarF(id); borrarDeNube("favoritos", "gasolinera_id", id); };

    const anadir = al.anadir, quitarA = al.quitar;
    al.anadir = (a) => {
      anadir(a);
      const local = al.todas()[0];
      enNube(async (c) => {
        if (al.todas().find((y) => y.id === local.id)?.nubeId) return;
        const r = await c.from("alertas").insert(alertaANube(local)).select("id").single();
        if (r.error) return avisar(r.error);
        if (!al.todas().some((y) => y.id === local.id)) return borrarDeNube("alertas", "id", r.data.id); // la quitó mientras se subía
        al.guardar(al.todas().map((y) => (y.id === local.id ? { ...y, nubeId: r.data.id } : y)));
      });
    };
    al.quitar = (id) => { const a = al.todas().find((x) => x.id === id); quitarA(id); if (a?.nubeId) borrarDeNube("alertas", "id", a.nubeId); };

    const guardarPerfil = pf.guardar;
    pf.guardar = (p) => {
      guardarPerfil(p);
      if (!usuario || silencioso) return;
      GR.guardar("nubePerfil", true); GR.guardar("nubeVehiculos", true);
      enNube(async (c) => { const avisos = []; await sincPerfil(c, usuario.id, avisos); await sincVehiculos(c, avisos); if (avisos.length) GR.toast("Guardado solo en este dispositivo", avisos[0], "alerta", 7000); });
    };
    const ponerTema = GR.ponerTema;
    GR.ponerTema = (t, guardarlo = true) => {
      ponerTema(t, guardarlo);
      if (guardarlo && usuario && !silencioso) { GR.guardar("nubePerfil", true); enNube((c) => sincPerfil(c, usuario.id, [])); }
    };

    const anadirV = ve.anadir, quitarV = ve.quitar;
    ve.anadir = (v) => { const x = anadirV(v); enNube(async (c) => { const avisos = []; await sincVehiculos(c, avisos); if (avisos.length) GR.toast("Guardado solo en este dispositivo", avisos[0], "alerta", 7000); }); return x; };
    ve.quitar = (id) => { const v = ve.todos().find((x) => x.id === id); quitarV(id); if (v && !v.principal) borrarDeNube("vehiculos", "id", id); };

    const anadirR = re.anadir, quitarR = re.quitar;
    re.anadir = (r) => { const x = anadirR(r); enNube(async (c) => { const avisos = []; await sincRepostajes(c, avisos); if (avisos.length) GR.toast("Guardado solo en este dispositivo", avisos[0], "alerta", 7000); }); return x; };
    // también si aún no consta como subido: puede estar subiéndose en este momento
    re.quitar = (id) => { quitarR(id); borrarDeNube("repostajes", "id", id); };
  }

  /* ---------- Opiniones: publicar, borrar y reportar ---------- */
  /** Devuelve el estado en que queda: una opinión retirada por moderación sigue oculta aunque se cambie el texto. */
  async function publicarOpinion(gasolinera, { nota, texto }) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta para publicar.");
    let r = await c.from("opiniones").insert({ gasolinera_id: gasolinera, valoracion: nota, comentario: texto }).select("estado").single();
    if (r.error?.code === "23505") r = await c.from("opiniones").update({ valoracion: nota, comentario: texto }).eq("gasolinera_id", gasolinera).eq("usuario_id", usuario.id).select("estado").single();
    if (r.error) throw new Error(r.error.code === "23503" ? "Esta gasolinera todavía no está en la base de datos. Inténtalo más tarde." : sinRed(r.error) ? "El servidor no responde. Tu opinión no se ha publicado; inténtalo más tarde." : mensaje(r.error));
    return r.data.estado;
  }
  async function borrarOpinion(id) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta.");
    const { error } = await c.from("opiniones").delete().eq("id", id); if (error) throw new Error(mensaje(error));
  }
  /** motivo: "spam", "ofensiva", "falsa" u "otra" (los que admite la base de datos). */
  async function reportarOpinion(id, motivo) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta para reportar una opinión.");
    const { error } = await c.from("reportes_opinion").insert({ opinion_id: id, motivo });
    if (error) throw new Error(error.code === "23505" ? "Ya habías reportado esta opinión." : mensaje(error));
  }

  /* ---------- Notificaciones con la web cerrada (Web Push) ---------- */
  const claveVapid = String(cfg.VAPID_PUBLIC_KEY || "");
  const mismosBytes = (a, b) => { const x = new Uint8Array(a || []); return x.length === b.length && x.every((v, i) => v === b[i]); };
  const push = {
    /** Una vez al día se vuelve a registrar: el servidor borra las suscripciones que el navegador da por
        caducadas, y si ha entrado otra persona los avisos tienen que ser los suyos. */
    async renovar() {
      if (!usuario || !push.disponible() || Notification.permission !== "granted" || !(await push.activa())) return;
      const v = GR.leer("nubePush", null);
      if (v && v.u === usuario.id && Date.now() - v.t < 86400000) return;
      await push.activar({ renovando: true });
    },
    disponible: () => configurada && claveVapid.length > 60 && "serviceWorker" in navigator && "PushManager" in window,
    async activa() { if (!push.disponible()) return false; const reg = await navigator.serviceWorker.getRegistration(); return !!(await reg?.pushManager.getSubscription()); },
    async activar({ renovando = false } = {}) {
      if (!push.disponible()) throw new Error("Este navegador no admite avisos con la web cerrada.");
      const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta para recibir avisos con la web cerrada.");
      const reg = await navigator.serviceWorker.ready;
      const bytes = Uint8Array.from(atobSeguro(claveVapid), (x) => x.charCodeAt(0));
      let s = await reg.pushManager.getSubscription();
      // una suscripción hecha con otra clave ya no recibe nada: se cambia por una nueva
      if (s && !mismosBytes(s.options.applicationServerKey, bytes)) { await s.unsubscribe(); s = null; }
      s = s || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes }));
      const j = s.toJSON();
      const { error } = await c.rpc("registrar_push", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
      if (error) { if (!renovando) await s.unsubscribe(); throw new Error(mensaje(error)); }
      GR.guardar("nubePush", { u: usuario.id, t: Date.now() });
    },
    async desactivar() {
      try { localStorage.removeItem("gr_nubePush"); } catch {}
      if (!("serviceWorker" in navigator)) return;
      const reg = await navigator.serviceWorker.getRegistration(), s = await reg?.pushManager?.getSubscription();
      if (!s) return;
      if (cliente && usuario) await cliente.from("suscripciones_push").delete().eq("endpoint", s.endpoint);
      await s.unsubscribe();
    },
  };

  /* ---------- Opiniones públicas (con o sin cuenta) ---------- */
  async function opinionesDe(gasolinera) {
    const c = await iniciar(); if (!c) return null;
    const [l, v] = await Promise.all([c.rpc("opiniones_de", { p_gasolinera: gasolinera }), c.rpc("valoracion_de", { p_gasolinera: gasolinera })]);
    if (l.error) throw new Error(mensaje(l.error));
    const media = v.data && v.data[0] ? Number(v.data[0].media) || null : null;
    return { lista: (l.data || []).map((o) => ({ id: o.id, nombre: o.autor, nota: o.valoracion, texto: o.comentario, fecha: Date.parse(o.creado_en), mia: o.es_mia })), media, total: v.data?.[0]?.total || 0 };
  }

  envolver();
  GR.nube = {
    configurada, iniciar, usuario: () => usuario, porCambiar: () => porCambiar, registrar, entrar, salir, recuperar, nuevaContrasena,
    sincronizar, exportar, borrarCuenta, opinionesDe, publicarOpinion, borrarOpinion, reportarOpinion, push, mensaje,
  };
  /* La librería de cuentas solo se descarga si hace falta: con una sesión guardada, al volver de un
     enlace del correo o en las páginas que la usan. */
  const haySesion = () => { try { return !!localStorage.getItem(SESION); } catch { return false; } };
  if (configurada && (haySesion() || /access_token|type=recovery|error_description/.test(location.hash) || /[?&]code=/.test(location.search) || ["cuenta", "opiniones"].includes(document.body.dataset.pagina))) iniciar();
})();
