/* ==========================================================
   LitroGo - service worker
   - La web se pide siempre a la red primero, para no quedarse en una versión vieja;
     la copia guardada solo se usa sin conexión.
   - Los precios y los demás servicios externos NO pasan por aquí: los precios guardados
     los gestiona js/comun.js, que sabe de cuándo son y avisa si no son de ahora.
   ========================================================== */
const CACHE = "litrogo-6";
const BASE = ["index.html", "buscador.html", "comparador.html", "ahorro.html", "estadisticas.html", "repostajes.html", "favoritos.html", "alertas.html", "cuenta.html", "opiniones.html", "privacidad.html",
  "css/estilos.css", "js/tema.js", "js/config.js", "js/calculos.js", "js/comun.js", "js/nube.js", "js/ui.js", "js/principal.js", "js/herramientas.js",
  "img/litrogo-logo.svg", "img/litrogo-logo-oscuro.svg", "img/litrogo-icono.svg", "favicon.svg", "fuentes/inter.woff2", "fuentes/sora.woff2"];

self.addEventListener("install", (ev) => { self.skipWaiting(); ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE.map((f) => new Request(f, { cache: "reload" }))))); });
self.addEventListener("activate", (ev) => ev.waitUntil(
  caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith("litrogo-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", (ev) => {
  const u = new URL(ev.request.url);
  if (ev.request.method !== "GET" || u.origin !== location.origin) return;
  const clave = u.origin + u.pathname; // sin parámetros: pueden llevar la dirección buscada
  // "no-cache" pregunta siempre si hay versión nueva: GitHub Pages deja guardar los archivos 10 minutos
  // y se podría mezclar una página nueva con el código anterior
  ev.respondWith(fetch(ev.request, { cache: "no-cache" }).then((r) => {
    if (r.ok && r.type === "basic" && !r.redirected) { const copia = r.clone(); ev.waitUntil(caches.open(CACHE).then((c) => c.put(clave, copia))); }
    return r;
  }).catch(async () => (await caches.match(clave)) || (ev.request.mode === "navigate" ? await caches.match("index.html") : null) || Response.error()));
});

self.addEventListener("push", (ev) => {
  let d = {}; try { d = ev.data.json() || {}; } catch {}   // "null" también es JSON
  const texto = d.texto || "";
  ev.waitUntil((async () => {
    // la misma alerta sustituye a su aviso anterior. Si el precio es otro, vuelve a sonar; si es el mismo (repetido), no
    const antes = d.etiqueta ? await self.registration.getNotifications({ tag: d.etiqueta }).catch(() => []) : [];
    const op = { body: texto, icon: "img/icono-192.png", badge: "img/icono-192.png", data: { url: d.url } };
    if (d.etiqueta) { op.tag = d.etiqueta; op.renotify = !antes.some((n) => n.body === texto); }
    await self.registration.showNotification(d.titulo || "LitroGo", op);
  })());
});
self.addEventListener("notificationclick", (ev) => {
  ev.notification.close();
  // solo páginas de esta web, venga lo que venga en el aviso
  let destino; try { destino = new URL(ev.notification.data?.url || "alertas.html", self.registration.scope); } catch {}
  if (!destino?.href.startsWith(self.registration.scope)) destino = new URL("alertas.html", self.registration.scope);
  ev.waitUntil(self.clients.matchAll({ type: "window" }).then((l) => { const v = l.find((c) => c.url.startsWith(destino.href)); return v ? v.focus() : self.clients.openWindow(destino.href); }));
});
