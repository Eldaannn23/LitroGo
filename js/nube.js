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

  let cliente = null, promesa = null, usuario = null, silencioso = false, porCambiar = false;
  const SESION = "litrogo-sesion";
  const ESPERA = Number(cfg.ESPERA_MS) || 20000;   // lo que se espera cada respuesta antes de cortar la petición
  const NO_RESPONDE = "El servidor de cuentas no responde.";
  /** De quién es la sesión guardada en el navegador (otra pestaña puede haberla cambiado). undefined: no se puede leer. */
  const idGuardado = () => { try { return JSON.parse(localStorage.getItem(SESION))?.user?.id || null; } catch { return undefined; } };
  /* Se apunta además de avisar: si la librería ya estaba en la caché, el aviso puede salir antes de que la página escuche */
  const pedirContrasena = () => { porCambiar = true; emitir("recuperarcontrasena", {}); };
  const emitir = (nombre, detalle) => window.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));

  /* Versión fija y con firma: si el CDN sirviera otro archivo, el navegador no lo ejecuta */
  const SDK = { version: "2.121.0", firma: "sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p" };
  function cargarScript(src) {
    return new Promise((ok, mal) => { const s = document.createElement("script"); s.src = src; s.integrity = SDK.firma; s.crossOrigin = "anonymous"; s.onload = ok; s.onerror = mal; document.head.appendChild(s); });
  }
  const conLimite = (p, ms) => { let r; return Promise.race([p, new Promise((_, mal) => { r = setTimeout(() => mal(new Error(NO_RESPONDE)), ms); })]).finally(() => clearTimeout(r)); };

  /** fetch que siempre termina: si no hay respuesta COMPLETA a tiempo, o se cancela el trabajo, corta la conexión. */
  const conPlazo = (trabajo) => async (url, op = {}) => {
    const ctl = new AbortController(), otras = [op.signal, trabajo?.ctl.signal].filter(Boolean);
    const cortar = (ev) => ctl.abort(ev.target.reason), reloj = setTimeout(() => ctl.abort(new Error(NO_RESPONDE)), ESPERA);
    for (const o of otras) { if (o.aborted) ctl.abort(o.reason); o.addEventListener("abort", cortar); }
    try {
      const r = await fetch(url, { ...op, signal: ctl.signal }), cuerpo = await r.arrayBuffer();
      return new Response(cuerpo.byteLength ? cuerpo : null, { status: r.status, statusText: r.statusText, headers: r.headers });
    } catch (err) { throw ctl.signal.aborted ? ctl.signal.reason : err; }
    finally { clearTimeout(reloj); otras.forEach((o) => o.removeEventListener("abort", cortar)); }
  };

  async function iniciar() {
    if (!configurada) return null;
    if (promesa) return promesa;
    promesa = (async () => {
      const recuperando = /type=recovery/.test(location.hash);
      if (!window.supabase?.createClient) {
        for (const cdn of ["https://cdn.jsdelivr.net/npm/", "https://unpkg.com/"]) {
          try { await conLimite(cargarScript(`${cdn}@supabase/supabase-js@${SDK.version}/dist/umd/supabase.js`), 15000); if (window.supabase?.createClient) break; } catch {}
        }
      }
      if (!window.supabase?.createClient) throw new Error("No se pudo cargar la librería de Supabase.");
      cliente = window.supabase.createClient(cfg.SUPABASE_URL.replace(/\/$/, ""), CLAVE, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: SESION },
        global: { fetch: conPlazo() },
      });
      // el aviso de sesión se escucha ANTES de leerla: así no se pierde el de recuperar la contraseña
      cliente.auth.onAuthStateChange((evento, sesion) => {
        const antes = usuario?.id;
        usuario = sesion?.user || null;
        if (trabajo && trabajo.uid !== usuario?.id) trabajo.ctl.abort(cancelado()); // lo que estuviera haciendo era de otra cuenta
        if (usuario) apropiar(usuario.id);
        // fuera de este aviso, porque la librería mantiene un bloqueo mientras lo entrega
        setTimeout(() => {
          emitir("cambiosesion", { evento, usuario });
          if (evento === "PASSWORD_RECOVERY") pedirContrasena();
          if (evento === "SIGNED_IN" && usuario && antes !== usuario.id) sincronizar();
        }, 0);
      });
      const { data } = await conLimite(cliente.auth.getSession(), 10000);
      usuario = data?.session?.user || null;
      if (usuario) apropiar(usuario.id);
      emitir("cambiosesion", { evento: "INICIAL", usuario });
      if (recuperando && usuario) pedirContrasena();
      push.renovar().catch((err) => { if (!err.cancelado) console.warn("Avisos:", err.message); });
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
    if (/^Otra pestaña/.test(m)) return m;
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
    return n(GR.favoritos.todos(), (x) => !x.subido && !x.porConfirmar) + n(GR.alertas.todas(), (x) => !x.nubeId) + n(GR.repostajes.todos(), (x) => !x.subido) + n(GR.vehiculos.todos(), (x) => !x.subido && x.marca)
      + n(cola.leer(), (x) => !x.hecho) + n(Object.values(GR.opiniones.todas()), ([o]) => o && !o.nube) + (GR.leer("nubePerfil", false) || GR.leer("nubeVehiculos", false) ? 1 : 0);
  }
  async function salir({ forzar = false } = {}) {
    const c = await iniciar(), conPendientes = () => {
      const n = sinSubir();
      if (n && !forzar) { const e = new Error(`Hay ${n === 1 ? "un dato que no se ha podido" : n + " datos que no se han podido"} guardar en tu cuenta. Si sales ahora se perderá.`); e.pendientes = n; throw e; }
    };
    if (c && usuario) {
      try {
        // en la fila: lo que se esté guardando termina antes, y nada más empieza hasta haber salido
        await enFila(async (nube, t) => {
          try { await subirTodo(nube, t); } catch (err) { if (err.cancelado) throw err; console.warn("LitroGo salir:", err.message); }
          conPendientes();
          await cerrarSesion(c);
        });
        return;
      } catch (err) { if (err.pendientes || (err.cancelado && usuario)) throw err; } // si no: la sesión ya no está, o no hay turno
    }
    if (idGuardado() || GR.leer("nubeDueno", null)) conPendientes(); // con sesión pero sin conexión también se perdería
    await cerrarSesion(c);
  }
  async function cerrarSesion(c) {
    const uid = usuario?.id || GR.leer("nubeDueno", null);
    if (c && usuario) {
      try { await conLimite(push.desactivar(), 10000); } catch {}
      try { await conLimite(c.auth.signOut({ scope: "local" }), 5000); } catch {} // primero la quita de aquí; el servidor solo la anula
    }
    usuario = null;
    limpiarDispositivo();
    apartado.quitar(uid);
    emitir("cambiosesion", { evento: "SIGNED_OUT", usuario: null });
  }
  /* Los datos de la cuenta no se quedan en un dispositivo que puede ser compartido, ni los hereda la siguiente.
     Se borra TODO lo de LitroGo menos el tema (es del aparato) y lo apartado de otra cuenta: así una clave nueva no se olvida. */
  const SE_QUEDAN = ["gr_tema", "gr_nubeApartado"];
  function limpiarDispositivo({ conSesion = true } = {}) {
    try { Object.keys(localStorage).filter((k) => (k.startsWith("gr_") && !SE_QUEDAN.includes(k)) || (conSesion && k === SESION)).forEach((k) => localStorage.removeItem(k)); } catch {}
  }

  /* ---------- De quién son los datos de este dispositivo ----------
     Si la sesión caduca sin haber salido, aquí siguen los datos de esa persona. Cuando entra OTRA se quitan antes
     de sincronizar, y lo que la primera no había podido subir se aparta hasta que vuelva (90 días como mucho). */
  const apartado = {
    leer: () => Object.fromEntries(Object.entries(GR.leer("nubeApartado", {})).filter(([, x]) => Date.now() - x.t < 90 * 86400000)),
    quitar(uid) { const t = apartado.leer(); delete t[uid]; if (Object.keys(t).length) GR.guardar("nubeApartado", t); else { try { localStorage.removeItem("gr_nubeApartado"); } catch {} } },
    guardar(uid) {
      const l = (k) => GR.leer(k, []), perfil = GR.leer("nubePerfil", false), coches = GR.leer("nubeVehiculos", false);
      const x = { favoritos: l("favoritos").filter((f) => !f.subido), alertas: l("alertas").filter((a) => !a.nubeId), repostajes: l("repostajes").filter((r) => !r.subido), vehiculos: l("vehiculos").filter((v) => v.marca && (coches || !v.subido)),
        nubeBorrar: cola.leer(), opiniones: Object.fromEntries(Object.entries(GR.opiniones.todas()).filter(([, [o]]) => o && !o.nube)) };
      if (!perfil && !coches && !Object.keys(x.opiniones).length && !["favoritos", "alertas", "repostajes", "vehiculos", "nubeBorrar"].some((k) => x[k].length)) return false;
      GR.guardar("nubeApartado", { ...apartado.leer(), [uid]: { ...x, t: Date.now(), perfil: perfil || coches ? GR.perfil.leer() : null, nubePerfil: perfil, nubeVehiculos: coches } });
      return true;
    },
    devolver(uid) {
      const x = apartado.leer()[uid]; if (!x) return;
      for (const k of ["favoritos", "alertas", "repostajes", "vehiculos", "nubeBorrar"]) {
        const l = GR.leer(k, []), yaEsta = (y) => l.some((z) => (k === "nubeBorrar" ? z.t === y.t && z.v === y.v : z.id === y.id)), hayPrincipal = l.some((z) => z.principal);
        GR.guardar(k, [...l, ...x[k].filter((y) => !yaEsta(y)).map((y) => (y.principal && hayPrincipal ? { ...y, principal: false } : y))]);
      }
      GR.guardar("opiniones", { ...x.opiniones, ...GR.opiniones.todas() });
      if (x.perfil && !GR.leer("perfil", null)) { enSilencio(() => GR.perfil.guardar(x.perfil)); GR.guardar("nubePerfil", x.nubePerfil); GR.guardar("nubeVehiculos", x.nubeVehiculos); }
      apartado.quitar(uid);
    },
  };
  function apropiar(uid) {
    const dueno = GR.leer("nubeDueno", null); if (dueno === uid) return;
    if (dueno) {
      const quedaba = apartado.guardar(dueno);
      limpiarDispositivo({ conSesion: false });
      if (quedaba) GR.toast("Datos de otra cuenta apartados", "Aquí había datos sin subir de otra cuenta. Volverán cuando esa cuenta entre de nuevo en este dispositivo.", "alerta", 9000);
    }
    GR.guardar("nubeDueno", uid);
    apartado.devolver(uid);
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
  const conMensaje = (err) => { throw sinRed(err) ? new Error(mensaje(err)) : err; };
  function exportar() {
    return enFila(async (c, t) => { const { data, error } = await pedir(t, c.rpc("exportar_mis_datos")); if (error) throw new Error(mensaje(error)); return data; }).catch(conMensaje);
  }
  /** Pide la contraseña otra vez: una sesión olvidada abierta no basta para borrar la cuenta. */
  async function borrarCuenta(contrasena) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Vuelve a entrar en tu cuenta.");
    const { email } = usuario, probar = () => c.auth.signInWithPassword({ email, password: contrasena });
    await enFila(async (nube) => {
      const r = await probar();
      if (r.error) throw new Error(/Invalid login/i.test(r.error.message) ? "La contraseña no es correcta." : mensaje(r.error));
      const x = await nube.rpc("borrar_mi_cuenta");
      if (x.error) {
        if (!incierta(x)) throw new Error(mensaje(x.error));
        // se ha perdido la respuesta: solo se da por borrada si la cuenta ya no existe
        const v = await probar();
        if (!v.error) throw new Error("No se ha podido borrar la cuenta. Inténtalo de nuevo.");
        if (!/Invalid login/i.test(v.error.message)) throw new Error("El servidor ha dejado de responder y no sabemos si la cuenta se ha borrado. Vuelve a intentarlo en unos minutos.");
      }
      await cerrarSesion(c);
    }).catch(conMensaje);
  }

  /* ---------- Conversión entre el navegador y la base de datos ---------- */
  const esUUID = (x) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
  const alertaANube = (a) => a.tipo === "zona"
    ? { tipo: "zona", lat: a.lat, lon: a.lon, radio_km: a.radio, nombre_zona: (a.zona || "").slice(0, 120), combustible_id: combNube(a.combustible), precio_objetivo: a.objetivo }
    : { tipo: "gasolinera", gasolinera_id: a.estacionId, combustible_id: combNube(a.combustible), precio_objetivo: a.objetivo };
  const alertaALocal = (r) => ({
    id: r.id, nubeId: r.id, creada: Date.parse(r.creado_en) || Date.now(), ultimoAviso: null,
    combustible: combLocal(r.combustible_id), objetivo: Number(r.precio_objetivo),
    ...(r.tipo === "zona"
      ? { tipo: "zona", lat: r.lat, lon: r.lon, radio: Number(r.radio_km), zona: r.nombre_zona || "Tu zona" }
      : { tipo: "estacion", estacionId: r.gasolinera_id, nombre: r.gasolinera_id }),
  });

  async function fichasGasolineras(c, t, ids) {
    if (!ids.length) return new Map();
    if (ids.length > 90) { // la API devuelve 1.000 filas como mucho, y cada gasolinera tiene hasta 10 precios
      const m = new Map(); for (let i = 0; i < ids.length; i += 90) (await fichasGasolineras(c, t, ids.slice(i, i + 90))).forEach((e, id) => m.set(id, e));
      return m;
    }
    const [g, p] = await Promise.all([
      c.from("gasolineras").select("id, rotulo, direccion, municipio, id_municipio, lat, lon, horario").in("id", ids),
      c.from("precios_actuales").select("gasolinera_id, combustible_id, precio").in("gasolinera_id", ids)
        .gt("fecha_ministerio", new Date(Date.now() - 24 * 3600000).toISOString()), // si la importación se para, mejor sin precio que con uno viejo
    ]);
    revisar(t, g); revisar(t, p);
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
  const cancelado = () => Object.assign(new Error("La sesión ha cambiado y la operación se ha cancelado. Vuelve a intentarlo."), { cancelado: true });
  /** ¿Sigue siendo la cuenta de este trabajo la que está dentro? Se mira también lo guardado: otra pestaña puede haberla cambiado. */
  const vigente = (t) => { const g = idGuardado(); return usuario?.id === t.uid && (g === undefined || g === t.uid); };
  /** Toda respuesta pasa por aquí ANTES de tocar nada de este dispositivo. */
  function revisar(t, r) {
    if (!vigente(t)) throw cancelado();
    if (t.ctl.signal.aborted) throw t.ctl.signal.reason;
    if (r.error && sinRed(r.error)) throw r.error;
    return r;
  }
  const pedir = async (t, consulta) => revisar(t, await consulta);
  /** Sin respuesta (o con un error de la puerta de enlace) no se sabe si el servidor lo ha hecho, o lo hará dentro de un momento. */
  const incierta = (r) => !!r.error && (!r.status || r.status >= 500);

  /* ---------- La fila ----------
     Todo lo que escribe en la cuenta va de uno en uno, también entre pestañas. El siguiente empieza cuando el anterior
     ha TERMINADO, nunca porque haya pasado un tiempo: los que tienen límite son las peticiones (se cortan y dan error)
     y el trabajo entero, así que la fila no se puede quedar parada.
     Cada trabajo nace con una cuenta y solo puede actuar con ella: si cambia la sesión, se corta y no toca nada. */
  const MAXIMO = 5 * 60000, TURNO = 60000;
  let fila = Promise.resolve(), trabajo = null;
  function enFila(fn, uid = usuario?.id || idGuardado()) {
    const r = fila.then(() => conCerrojo(() => trabajar(fn, uid)));
    fila = r.catch(() => {});
    return r;
  }
  async function conCerrojo(fn) {
    if (!navigator.locks) return fn();
    const espera = new AbortController(), reloj = setTimeout(() => espera.abort(), TURNO); let dentro = false;
    try { return await navigator.locks.request("litrogo-nube", { signal: espera.signal }, () => { dentro = true; clearTimeout(reloj); return fn(); }); }
    catch (err) { throw dentro || err?.name !== "AbortError" ? err : new Error("Otra pestaña de LitroGo lleva un rato guardando datos. Ciérrala o inténtalo en un momento."); }
    finally { clearTimeout(reloj); }
  }
  async function trabajar(fn, uid) {
    const c = await iniciar(), t = { uid, ctl: new AbortController() };
    if (!c) throw new Error(NO_RESPONDE);
    if (!uid || !vigente(t)) throw cancelado();
    const reloj = setTimeout(() => t.ctl.abort(new Error(NO_RESPONDE)), MAXIMO);
    // un cliente propio: sus peticiones llevan siempre la identidad de este trabajo, o no salen
    const llave = async () => {
      const { data, error } = await conLimite(c.auth.getSession(), ESPERA);
      if (error && sinRed(error)) throw error;
      if (data?.session?.user?.id !== uid || !vigente(t)) throw cancelado();
      return data.session.access_token;
    };
    trabajo = t;
    try { await llave(); return await fn(window.supabase.createClient(cfg.SUPABASE_URL.replace(/\/$/, ""), CLAVE, { accessToken: llave, global: { fetch: conPlazo(t) }, db: { retry: false } }), t); }
    finally { clearTimeout(reloj); trabajo = null; }
  }

  /* Escrituras cortadas sin saber si llegaron: durante dos minutos pueden aparecer en el servidor. Mientras tanto,
     un borrado se repite (por si el alta llega después) y un favorito no se da por subido (por si lo que llega es el borrado). */
  const dudas = {
    leer: () => GR.leer("nubeDudas", []).filter((x) => x.hasta > Date.now()),
    hasta: (t, v) => dudas.leer().find((x) => x.t === t && x.v === v)?.hasta || 0,
    poner(t, v, hasta) { const l = dudas.leer().filter((x) => !(x.t === t && x.v === v)); if (hasta > Date.now()) l.push({ t, v, hasta }); GR.guardar("nubeDudas", l); },
  };
  async function escribir(t, tabla, id, consulta) {
    const antes = dudas.hasta(tabla, id);
    dudas.poner(tabla, id, Date.now() + 120000);          // se apunta antes: vale también si se cierra la pestaña a mitad
    const r = await consulta;
    if (!incierta(r) && vigente(t)) dudas.poner(tabla, id, antes);
    return revisar(t, r);
  }

  const cola = {
    leer: () => GR.leer("nubeBorrar", []),
    esta: (t, v) => cola.leer().some((x) => x.t === t && x.v === v),
    de: (t) => new Set(cola.leer().filter((x) => x.t === t).map((x) => x.v)),
    poner(t, c, v, mas) { GR.guardar("nubeBorrar", [...cola.leer().filter((x) => !(x.t === t && x.v === v)), { t, c, v, ...mas }]); },
    quitar(t, v) { GR.guardar("nubeBorrar", cola.leer().filter((x) => !(x.t === t && x.v === v))); },
  };
  async function borrarUno(c, t, x) {
    const enDuda = dudas.hasta(x.t, x.v), r = await escribir(t, x.t, x.v, c.from(x.t).delete().eq(x.c, x.v));
    if (!r.error && cola.esta(x.t, x.v)) { if (enDuda) cola.poner(x.t, x.c, x.v, { hecho: true }); else cola.quitar(x.t, x.v); }
    return r;
  }
  async function borrarPendientes(c, t) { for (const x of cola.leer()) if (cola.esta(x.t, x.v)) await borrarUno(c, t, x); }
  function enSilencio(fn) { silencioso = true; try { fn(); } finally { silencioso = false; } }
  /** Marca de "hay cambios sin subir". Es distinta cada vez: solo se quita si nadie ha cambiado nada mientras se subía. */
  const apuntarCambio = (k) => GR.guardar(k, GR.nuevoId());
  const mismaAlerta = (a, r) => { const n = alertaANube(a); return n.tipo === r.tipo && n.combustible_id === r.combustible_id && Math.abs(n.precio_objetivo - r.precio_objetivo) < 0.0005 &&
    (n.tipo === "gasolinera" ? n.gasolinera_id === r.gasolinera_id : Math.abs(n.lat - r.lat) < 0.001 && Math.abs(n.lon - r.lon) < 0.001 && Number(n.radio_km) === Number(r.radio_km)); };

  async function sincPerfil(c, t, avisos) {
    for (let vez = 0; vez < 4; vez++) {
      const { data: perf, error } = await pedir(t, c.from("perfiles").select("nombre, preferencias, tipo_cuenta, actualizado_en").eq("id", t.uid).maybeSingle());
      if (error || !perf) { avisos.push(mensaje(error || "Perfil no encontrado")); return; }
      GR.guardar("tipoCuenta", perf.tipo_cuenta);
      const local = GR.perfil.leer(), marca = GR.leer("nubePerfil", false), pref = perf.preferencias || {};
      if (marca || !Object.keys(pref).length) {                         // cambios locales sin subir, o cuenta recién creada
        // solo si nadie lo ha cambiado desde que se ha leído: una petición vieja que llegue tarde ya no gana a la nueva
        const r = await pedir(t, c.from("perfiles").update({ nombre: String(local.nombre || perf.nombre || "").slice(0, 60), preferencias: { combustible: local.combustible, radio: local.radio, ubicacion: local.ubicacion, tema: GR.leer("tema", null) } })
          .eq("id", t.uid).eq("actualizado_en", perf.actualizado_en).select("actualizado_en"));
        if (r.error) { avisos.push(mensaje(r.error)); return; }
        if (!r.data.length) continue;                                   // ha cambiado entre medias: se lee otra vez
        GR.guardar("nubePerfilVisto", r.data[0].actualizado_en);
        if (GR.leer("nubePerfil", false) === marca) GR.guardar("nubePerfil", false);
        if (perf.nombre && !GR.perfil.leer().nombre) enSilencio(() => GR.perfil.guardar({ ...GR.perfil.leer(), nombre: perf.nombre }));
      } else if (GR.leer("nubePerfilVisto", null) !== perf.actualizado_en) { // ha cambiado en otro dispositivo
        enSilencio(() => {
          GR.perfil.guardar({ ...local, nombre: perf.nombre || local.nombre, combustible: GR.combustible(pref.combustible).id, radio: Math.min(50, Math.max(2, Number(pref.radio) || local.radio)),
            ubicacion: ["preguntar", "siempre", "nunca"].includes(pref.ubicacion) ? pref.ubicacion : local.ubicacion });
          if (["claro", "oscuro"].includes(pref.tema) && pref.tema !== GR.temaActual()) GR.ponerTema(pref.tema);
        });
        GR.guardar("nubePerfilVisto", perf.actualizado_en);
      }
      return;
    }
    avisos.push("Tus preferencias se están cambiando a la vez en otro dispositivo. Se guardarán en la próxima sincronización.");
  }

  async function sincVehiculos(c, t, avisos) {
    const { data: nube, error } = await pedir(t, c.from("vehiculos").select("*"));
    if (error) { avisos.push(mensaje(error)); return; }
    const locales = GR.vehiculos.todos(), marca = GR.leer("nubeVehiculos", false), enNube = new Map(nube.map((v) => [v.id, v])), cambioId = new Map(), fallidos = new Set();
    let hayPrincipal = nube.some((v) => v.principal);
    for (const v of locales) {
      const igual = !v.subido && nube.find((n) => { const x = vehiculoALocal(n); return n.id === v.id || (x.marca === (v.marca || "") && x.modelo === (v.modelo || "")); });
      if (igual) { cambioId.set(v.id, igual.id); continue; }
      if (v.subido && enNube.has(v.id)) {                              // editado aquí sin conexión
        if (!marca) continue;
        const antes = enNube.get(v.id); let q = c.from("vehiculos").update(vehiculoANube(v)).eq("id", v.id);
        if (antes.actualizado_en) q = q.eq("actualizado_en", antes.actualizado_en);
        const r = await pedir(t, q.select("*"));
        if (r.error || !r.data.length) { fallidos.add(v.id); if (r.error) avisos.push(mensaje(r.error)); } else enNube.set(v.id, r.data[0]);
        continue;
      }
      if (v.subido || (hayPrincipal && !v.marca)) continue;            // borrado en otro sitio, o el vehículo de ejemplo
      const fila = { ...vehiculoANube(v), id: v.id, principal: v.principal && !hayPrincipal };
      let r = await escribir(t, "vehiculos", v.id, c.from("vehiculos").insert(fila));
      if (r.error?.code === "23505" && /un_principal/.test(r.error.message)) { fila.principal = false; r = await escribir(t, "vehiculos", v.id, c.from("vehiculos").insert(fila)); }
      if (r.error && r.error.code !== "23505") avisos.push(mensaje(r.error)); else { enNube.set(v.id, fila); hayPrincipal = hayPrincipal || fila.principal; }
    }
    const elegido = locales.find((v) => v.principal)?.id;
    if (marca || !hayPrincipal) await marcarPrincipal(c, t, cambioId.get(elegido) || elegido, enNube);
    // sin esperas desde aquí: lo que la persona haya cambiado mientras tanto no se pisa
    const cambiado = GR.leer("nubeVehiculos", false) !== marca, ahora = GR.vehiculos.todos(), borrados = cola.de("vehiculos"), nuevoIdDe = (v) => cambioId.get(v.id) || v.id;
    if (!cambiado && !fallidos.size) GR.guardar("nubeVehiculos", false);
    const subidos = [...enNube.values()].filter((v) => !borrados.has(v.id)).map((v) => {
      const aqui = (cambiado || fallidos.has(v.id)) && ahora.find((x) => nuevoIdDe(x) === v.id);
      return aqui ? { ...aqui, id: v.id, subido: true } : vehiculoALocal(v);
    });
    let lista = [...subidos, ...ahora.filter((v) => !v.subido && !cambioId.has(v.id) && !enNube.has(v.id) && v.marca)];
    if (!lista.length) lista = ahora;
    const deAqui = ahora.find((v) => v.principal), manda = (cambiado && deAqui && lista.find((v) => v.id === nuevoIdDe(deAqui))) || lista.find((v) => v.principal) || lista[0];
    lista = lista.map((v) => ({ ...v, principal: v.id === manda.id }));
    GR.vehiculos.guardar(lista);
    if (cambioId.size) GR.repostajes.guardar(GR.repostajes.todos().map((r) => (cambioId.has(r.vehiculoId) ? { ...r, vehiculoId: cambioId.get(r.vehiculoId) } : r)));
    const p = lista.find((v) => v.principal), combustible = GR.perfil.leer().combustible;
    enSilencio(() => GR.perfil.guardar({ ...GR.perfil.leer(), marca: p.marca, modelo: p.modelo, anio: p.anio, consumo: p.consumo, deposito: p.deposito, vehiculo: GR.nombreCoche(p), combustible: marca || cambiado ? combustible : p.combustible || combustible }));
  }
  async function marcarPrincipal(c, t, id, enNube) {
    if (!id || !enNube.has(id) || enNube.get(id).principal) return;
    await pedir(t, c.from("vehiculos").update({ principal: false }).eq("principal", true)); // solo puede haber uno
    await pedir(t, c.from("vehiculos").update({ principal: true }).eq("id", id));
    enNube.forEach((v, k) => enNube.set(k, { ...v, principal: k === id }));
  }

  const comoSubido = (id) => (dudas.hasta("favoritos", id) ? { subido: false, porConfirmar: true } : { subido: true, porConfirmar: undefined });
  async function sincFavoritos(c, t, avisos) {
    const { data, error } = await pedir(t, c.from("favoritos").select("gasolinera_id"));
    if (error) { avisos.push(mensaje(error)); return; }
    const enNube = new Set(data.map((f) => f.gasolinera_id));
    for (const f of GR.favoritos.todos().filter((f) => !f.subido && !enNube.has(f.id))) {
      if (!GR.favoritos.es(f.id)) continue;                            // la ha quitado mientras tanto
      const r = await escribir(t, "favoritos", f.id, c.from("favoritos").insert({ gasolinera_id: f.id }));
      if (!r.error || r.error.code === "23505") enNube.add(f.id); else avisos.push(mensaje(r.error));
    }
    const fichas = await fichasGasolineras(c, t, [...enNube].filter((id) => !GR.favoritos.es(id))), borrados = cola.de("favoritos");
    const actuales = GR.favoritos.todos().filter((f) => enNube.has(f.id) || !f.subido).map((f) => (enNube.has(f.id) ? { ...f, ...comoSubido(f.id) } : f));
    fichas.forEach((e, id) => { if (!borrados.has(id) && !actuales.some((f) => f.id === id)) actuales.push({ ...e, añadido: Date.now(), subido: true }); });
    GR.guardar("favoritos", actuales);
  }

  async function sincAlertas(c, t, avisos) {
    const { data, error } = await pedir(t, c.from("alertas").select("*").neq("estado", "cumplida"));
    if (error) { avisos.push(mensaje(error)); return; }
    // el identificador lo pone el navegador: si un alta se repite porque se perdió la respuesta, el servidor la reconoce
    GR.alertas.guardar(GR.alertas.todas().map((a) => (a.nubeId || esUUID(a.id) ? a : { ...a, id: GR.nuevoId() })));
    const enNube = new Map(data.map((r) => [r.id, r])), nuevos = new Map(), borradas = () => cola.de("alertas");
    for (const a of GR.alertas.todas().filter((a) => !a.nubeId)) {
      const igual = enNube.has(a.id) ? { id: a.id } : data.find((r) => mismaAlerta(a, r) && !borradas().has(r.id) && ![...nuevos.values()].includes(r.id) && !GR.alertas.todas().some((x) => x.nubeId === r.id));
      if (igual) { nuevos.set(a.id, igual.id); continue; }
      if (!GR.alertas.todas().some((x) => x.id === a.id)) continue;    // la ha quitado mientras tanto
      const r = await escribir(t, "alertas", a.id, c.from("alertas").insert({ id: a.id, ...alertaANube(a) }));
      if (r.error && r.error.code !== "23505") avisos.push(mensaje(r.error)); else { nuevos.set(a.id, a.id); enNube.set(a.id, null); }
    }
    const fichas = await fichasGasolineras(c, t, [...new Set(data.filter((r) => r.gasolinera_id).map((r) => r.gasolinera_id))]), fuera = borradas();
    const lista = GR.alertas.todas().map((a) => (nuevos.has(a.id) ? { ...a, nubeId: nuevos.get(a.id) } : a)).filter((a) => !a.nubeId || enNube.has(a.nubeId));
    enNube.forEach((r, id) => {
      if (!r || fuera.has(id)) return;
      const local = lista.find((a) => a.nubeId === id), e = fichas.get(r.gasolinera_id), ficha = e ? { nombre: `${e.rotulo} - ${e.municipio}`, lat: e.lat, lon: e.lon } : {};
      if (local) { local.objetivo = Number(r.precio_objetivo); if (e && local.lat == null) Object.assign(local, ficha); }
      else lista.push({ ...alertaALocal(r), ...ficha });
    });
    GR.alertas.guardar(lista);
  }

  async function sincRepostajes(c, t, avisos) {
    const { data, error } = await pedir(t, c.from("repostajes").select("*").order("fecha", { ascending: false }).limit(1000));
    if (error) { avisos.push(mensaje(error)); return; }
    const enNube = new Map(data.map((r) => [r.id, r])), vehs = new Set(GR.vehiculos.todos().filter((v) => v.subido).map((v) => v.id));
    for (const r of GR.repostajes.todos().filter((r) => !r.subido && !enNube.has(r.id))) {
      if (!GR.repostajes.todos().some((y) => y.id === r.id)) continue; // lo ha quitado mientras tanto
      const alta = (cambios) => escribir(t, "repostajes", r.id, c.from("repostajes").insert({ ...repostajeANube(r, vehs), ...cambios }));
      let x = await alta();
      if (x.error?.code === "23503") x = await alta({ gasolinera_id: null }); // gasolinera que aún no está en la base
      if (x.error && x.error.code !== "23505") avisos.push(mensaje(x.error)); else enNube.set(r.id, null);
    }
    const fichas = await fichasGasolineras(c, t, [...new Set(data.map((r) => r.gasolinera_id).filter(Boolean))].slice(0, 200)), borrados = cola.de("repostajes");
    const lista = GR.repostajes.todos().filter((r) => !r.subido || enNube.has(r.id) || data.length === 1000).map((r) => (enNube.has(r.id) ? { ...r, subido: true } : r));
    enNube.forEach((r, id) => { if (r && !borrados.has(id) && !lista.some((x) => x.id === id)) { const e = fichas.get(r.gasolinera_id); lista.push({ ...repostajeALocal(r), nombre: e ? `${e.rotulo} - ${e.municipio}` : "" }); } });
    GR.repostajes.guardar(lista.sort((a, b) => b.fecha - a.fecha));
  }

  async function sincOpiniones(c, t, avisos) {
    for (const [gid, [o]] of Object.entries(GR.opiniones.todas())) {
      if (!o || o.nube) continue;
      const r = await pedir(t, c.from("opiniones").insert({ gasolinera_id: gid, valoracion: o.nota, comentario: o.texto }));
      if (r.error && r.error.code !== "23505") { avisos.push(mensaje(r.error)); continue; }
      const l = GR.opiniones.todas(); if (l[gid]?.[0]?.texto === o.texto) { l[gid][0].nube = true; GR.guardar("opiniones", l); }
    }
  }

  async function subirTodo(c, t) {
    const avisos = [];
    await borrarPendientes(c, t);
    for (const parte of [sincPerfil, sincVehiculos, sincFavoritos, sincAlertas, sincRepostajes, sincOpiniones]) await parte(c, t, avisos);
    GR.guardar("nubeUltima", Date.now());
    return [...new Set(avisos)];
  }
  let sincronizando = null;
  function sincronizar() {
    const uid = usuario?.id; if (!uid) return Promise.resolve(null);
    if (sincronizando?.uid === uid) return sincronizando.p;             // la de otra cuenta no vale
    const yo = { uid };
    yo.p = enFila(subirTodo, uid).then((avisos) => {
      clearTimeout(reintento); reintento = null; fallos = 0;
      emitir("nubesincronizada", { avisos }); return { avisos };
    }, (err) => {
      if (err?.cancelado) return null;
      console.warn("LitroGo sincronizar:", err?.message || err); reintentar();
      const r = { avisos: [mensaje(err)], error: true }; emitir("nubesincronizada", r); return r;
    }).finally(() => { if (sincronizando === yo) sincronizando = null; });
    sincronizando = yo;
    return yo.p;
  }
  /* Tras un fallo se vuelve a probar solo: a los 30 s, 1 min, 2 min... hasta cada 10 min */
  let reintento = null, fallos = 0;
  function reintentar() {
    if (reintento) return;
    reintento = setTimeout(() => { reintento = null; if (usuario) sincronizar(); }, Math.min(600000, 30000 * 2 ** fallos++));
  }

  /* ---------- Guardar en la nube cada cambio (si hay sesión) ----------
     Si falla, el dato sigue aquí sin la marca de subido y se sube en la próxima sincronización. */
  const SOLO_AQUI = "Guardado solo en este dispositivo", MAS_TARDE = "Se borrará de tu cuenta más tarde";
  const avisar = (err, titulo = SOLO_AQUI) => GR.toast(titulo, typeof err === "string" ? err : mensaje(err), "alerta", 7000);
  async function enNube(fn, titulo) {
    const uid = usuario?.id || idGuardado(); if (!configurada || !uid || silencioso) return;
    try { await enFila(fn, uid); } catch (err) { if (err?.cancelado) return; avisar(err, titulo); if (sinRed(err)) reintentar(); }
  }
  const conAvisos = (...partes) => enNube(async (c, t) => { const avisos = []; for (const p of partes) await p(c, t, avisos); if (avisos.length) avisar(avisos[0]); });
  /** Los datos de aquí son de una cuenta, aunque su sesión aún no haya cargado o haya caducado: los cambios se apuntan igual. */
  const conCuenta = () => configurada && !silencioso && !!(usuario || idGuardado() || GR.leer("nubeDueno", null));
  function borrarDeNube(tabla, columna, valor) {
    if (!conCuenta()) return;
    cola.poner(tabla, columna, valor);
    enNube(async (c, t) => {
      const x = cola.leer().find((y) => y.t === tabla && y.v === valor); if (!x) return; // la ha vuelto a añadir
      const r = await borrarUno(c, t, x); if (r.error) avisar(r.error, MAS_TARDE);
    }, MAS_TARDE);
  }
  function envolver() {
    const f = GR.favoritos, al = GR.alertas, pf = GR.perfil, ve = GR.vehiculos, re = GR.repostajes;
    const alternar = f.alternar, quitarF = f.quitar;
    f.alternar = (e) => {
      const on = alternar(e);
      if (!on) { borrarDeNube("favoritos", "gasolinera_id", e.id); return on; }
      cola.quitar("favoritos", e.id);
      enNube(async (c, t) => {
        if (!f.todos().some((x) => x.id === e.id && !x.subido)) return; // la ha quitado, o ya se ha subido
        const r = await escribir(t, "favoritos", e.id, c.from("favoritos").insert({ gasolinera_id: e.id }));
        if (r.error && r.error.code !== "23505") return avisar(r.error);
        GR.guardar("favoritos", f.todos().map((x) => (x.id === e.id ? { ...x, ...comoSubido(e.id) } : x)));
      });
      return on;
    };
    f.quitar = (id) => { quitarF(id); borrarDeNube("favoritos", "gasolinera_id", id); };

    const anadir = al.anadir, quitarA = al.quitar;
    al.anadir = (a) => {
      anadir(a);
      const { id } = al.todas()[0];
      enNube(async (c, t) => {
        const local = al.todas().find((y) => y.id === id); if (!local || local.nubeId) return;
        const r = await escribir(t, "alertas", id, c.from("alertas").insert({ id, ...alertaANube(local) }));
        if (r.error && r.error.code !== "23505") return avisar(r.error);
        al.guardar(al.todas().map((y) => (y.id === id ? { ...y, nubeId: id } : y)));
      });
    };
    // también si aún no consta como subida: puede estar subiéndose en este momento
    al.quitar = (id) => { const a = al.todas().find((x) => x.id === id), suyo = a?.nubeId || id; quitarA(id); if (a && esUUID(suyo)) borrarDeNube("alertas", "id", suyo); };

    const guardarPerfil = pf.guardar;
    pf.guardar = (p) => {
      guardarPerfil(p);
      if (!conCuenta()) return;
      apuntarCambio("nubePerfil"); apuntarCambio("nubeVehiculos");
      conAvisos(sincPerfil, sincVehiculos);
    };
    const ponerTema = GR.ponerTema;
    GR.ponerTema = (t, guardarlo = true) => {
      ponerTema(t, guardarlo);
      if (guardarlo && conCuenta()) { apuntarCambio("nubePerfil"); conAvisos(sincPerfil); }
    };

    const anadirV = ve.anadir, quitarV = ve.quitar;
    ve.anadir = (v) => { const x = anadirV(v); conAvisos(sincVehiculos); return x; };
    ve.quitar = (id) => { const v = ve.todos().find((x) => x.id === id); quitarV(id); if (v && !v.principal) borrarDeNube("vehiculos", "id", id); };

    const anadirR = re.anadir, quitarR = re.quitar;
    re.anadir = (r) => { const x = anadirR(r); conAvisos(sincRepostajes); return x; };
    re.quitar = (id) => { quitarR(id); borrarDeNube("repostajes", "id", id); };
  }

  /* ---------- Opiniones: publicar, borrar y reportar ---------- */
  /** Devuelve el estado en que queda: una opinión retirada por moderación sigue oculta aunque se cambie el texto. */
  async function publicarOpinion(gasolinera, { nota, texto }) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta para publicar.");
    return enFila(async (n, t) => {
      let r = await pedir(t, n.from("opiniones").insert({ gasolinera_id: gasolinera, valoracion: nota, comentario: texto }).select("estado").single());
      if (r.error?.code === "23505") r = await pedir(t, n.from("opiniones").update({ valoracion: nota, comentario: texto }).eq("gasolinera_id", gasolinera).eq("usuario_id", t.uid).select("estado").single());
      if (r.error) throw new Error(r.error.code === "23503" ? "Esta gasolinera todavía no está en la base de datos. Inténtalo más tarde." : mensaje(r.error));
      return r.data.estado;
    }).catch((err) => { throw sinRed(err) ? new Error("El servidor no responde y no sabemos si tu opinión se ha publicado. Vuelve a enviarla más tarde: no saldrá repetida.") : err; });
  }
  async function borrarOpinion(id) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta.");
    return enFila(async (n, t) => { const { error } = await pedir(t, n.from("opiniones").delete().eq("id", id)); if (error) throw new Error(mensaje(error)); }).catch(conMensaje);
  }
  /** motivo: "spam", "ofensiva", "falsa" u "otra" (los que admite la base de datos). */
  async function reportarOpinion(id, motivo) {
    const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta para reportar una opinión.");
    return enFila(async (n, t) => { const { error } = await pedir(t, n.from("reportes_opinion").insert({ opinion_id: id, motivo })); if (error) throw new Error(error.code === "23505" ? "Ya habías reportado esta opinión." : mensaje(error)); }).catch(conMensaje);
  }

  /* ---------- Notificaciones con la web cerrada (Web Push) ---------- */
  const claveVapid = String(cfg.VAPID_PUBLIC_KEY || "");
  const mismosBytes = (a, b) => { const x = new Uint8Array(a || []); return x.length === b.length && x.every((v, i) => v === b[i]); };
  const bytesVapid = () => Uint8Array.from(atobSeguro(claveVapid), (x) => x.charCodeAt(0));
  const suscripcion = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  let bajas = 0; // cuántas veces se han desactivado desde esta página
  const push = {
    /** Al abrir la web: se vuelve a registrar si el navegador ha cancelado o cambiado la suscripción, si es de otra clave o de otra
        persona y, en todo caso, una vez al día, porque el servidor borra las que el servicio de avisos da por caducadas.
        "nubePush" existe mientras la persona los quiera (desactivar y salir lo borran): sin él no se crea ninguna nueva. */
    async renovar() {
      if (!usuario || !push.disponible() || Notification.permission !== "granted") return;
      const v = GR.leer("nubePush", null), suyo = v?.u === usuario.id, s = await suscripcion();
      if (!s && !suyo) return;
      if (s && suyo && v.e === s.endpoint && mismosBytes(s.options.applicationServerKey, bytesVapid()) && Date.now() - v.t < 86400000) return;
      await push.activar({ renovando: true });
    },
    disponible: () => configurada && claveVapid.length > 60 && "serviceWorker" in navigator && "PushManager" in window,
    async activa() { return push.disponible() && !!(await suscripcion()); },
    async activar({ renovando = false } = {}) {
      if (!push.disponible()) throw new Error("Este navegador no admite avisos con la web cerrada.");
      const c = await iniciar(); if (!c || !usuario) throw new Error("Entra en tu cuenta para recibir avisos con la web cerrada.");
      const antes = bajas, reg = await navigator.serviceWorker.ready, bytes = bytesVapid();
      let s = await reg.pushManager.getSubscription();
      // una suscripción hecha con otra clave ya no recibe nada: se cambia por una nueva
      if (s && !mismosBytes(s.options.applicationServerKey, bytes)) { await s.unsubscribe(); s = null; }
      s = s || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes }).catch((err) => {
        console.warn("Avisos:", err.name, err.message); // lo da el navegador, en inglés
        throw new Error(err.name === "NotAllowedError" ? "Permite las notificaciones en el navegador para activarlos." : "El servicio de avisos de tu navegador no ha aceptado el registro. Prueba dentro de unos minutos.");
      }));
      const j = s.toJSON();
      if (bajas !== antes) { await s.unsubscribe(); return; } // los ha desactivado mientras el navegador contestaba
      await enFila(async (n, t) => {
        const { error } = await pedir(t, n.rpc("registrar_push", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }));
        if (error) throw new Error(mensaje(error));
        if (bajas !== antes) { await pedir(t, n.from("suscripciones_push").delete().eq("endpoint", j.endpoint)); await s.unsubscribe(); return; } // o mientras se registraba
        GR.guardar("nubePush", { u: t.uid, t: Date.now(), e: j.endpoint });
      }).catch(async (err) => { if (!renovando) await s.unsubscribe(); return conMensaje(err); });
      emitir("avisospush");
    },
    async desactivar() {
      bajas++;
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
  window.addEventListener("online", () => { if (usuario) sincronizar(); });
  const haySesion = () => { try { return !!localStorage.getItem(SESION); } catch { return false; } };
  GR.nube = {
    configurada, iniciar, haySesion, usuario: () => usuario, porCambiar: () => porCambiar, registrar, entrar, salir, recuperar, nuevaContrasena,
    sincronizar, exportar, borrarCuenta, opinionesDe, publicarOpinion, borrarOpinion, reportarOpinion, push, mensaje,
  };
  /* La librería de cuentas solo se descarga si hace falta: con una sesión guardada, al volver de un
     enlace del correo o en las páginas que la usan. */
  if (configurada && (haySesion() || /access_token|type=recovery|error_description/.test(location.hash) || /[?&]code=/.test(location.search) || ["cuenta", "opiniones"].includes(document.body.dataset.pagina))) iniciar();
})();
