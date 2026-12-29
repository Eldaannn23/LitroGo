// Revisiones del código sin abrir el navegador: enlaces, identificadores, secretos, CSP, contraste y SEO.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

process.chdir(new URL("..", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
const leer = (f) => readFileSync(f, "utf8");
const paginas = readdirSync(".").filter((f) => f.endsWith(".html"));
const completas = paginas.filter((f) => !["mapa.html", "herramientas.html", "404.html"].includes(f));

test("todos los enlaces y archivos locales existen", () => {
  for (const f of paginas) for (const [, u] of leer(f).matchAll(/(?:href|src)="([^"#]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(u)) continue;
    const ruta = u.replace(/^\/LitroGo\//, "").split(/[?#]/)[0];
    assert.ok(ruta === "" || existsSync(ruta), `${f} → ${u}`);
  }
  for (const f of ["js/ui.js", "js/herramientas.js", "js/principal.js", "js/redirigir.js"]) for (const [, u] of leer(f).matchAll(/["'(]([a-z]+\.html)/g)) assert.ok(existsSync(u), `${f} → ${u}`);
});
test("identificadores únicos, etiquetas con su campo e ids que usa el código", () => {
  const usados = (js) => [...leer(js).matchAll(/\$\("#([\w-]+)"\)/g)].map((m) => m[1]);
  const generados = leer("js/principal.js") + leer("js/herramientas.js") + leer("js/ui.js");
  const todas = completas.map(leer).join("");
  for (const f of completas) {
    const h = leer(f), ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, f + " repite un id");
    for (const [, id] of h.matchAll(/<label for="([^"]+)"/g)) assert.ok(ids.includes(id), `${f}: etiqueta sin campo ${id}`);
  }
  for (const id of usados("js/principal.js")) assert.ok(leer("buscador.html").includes(`id="${id}"`) || generados.includes(`id="${id}"`), "buscador sin #" + id);
  for (const id of usados("js/herramientas.js")) assert.ok(todas.includes(`id="${id}"`) || generados.includes(`id="${id}"`), "ninguna página tiene #" + id);
});
test("sin código en línea y con política de contenido en todas las páginas", () => {
  for (const f of paginas) {
    const h = leer(f);
    assert.ok(!/<script(?![^>]*(src=|application\/ld\+json))/.test(h), f + " tiene un script en línea");
    assert.ok(!/\son\w+="/.test(h), f + " tiene manejadores en línea");
  }
  for (const f of completas) assert.match(leer(f), /Content-Security-Policy" content="default-src 'self'; script-src 'self' (?!.*unsafe-inline[^;]*;.*script)/, f);
  for (const f of ["js/comun.js", "js/ui.js", "js/herramientas.js", "js/principal.js", "js/nube.js"]) assert.ok(!/\beval\(|new Function|document\.write/.test(leer(f)), f);
});
test("no hay secretos en los archivos ni en el historial de git", { skip: !existsSync(".git") && "no es un repositorio git" }, () => {
  const malo = /sb_secret_[A-Za-z0-9_]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY|AIza[0-9A-Za-z_-]{35}|gh[pousr]_[A-Za-z0-9]{36}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}/;
  const lista = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter((f) => f && existsSync(f) && !/\.(png|svg|woff2)$|package-lock/.test(f));
  for (const f of lista) assert.ok(!malo.test(leer(f)), "posible secreto en " + f);
  assert.ok(!malo.test(execFileSync("git", ["log", "-p", "--all", "--", ".", ":!package-lock.json"], { encoding: "utf8", maxBuffer: 1 << 28 })), "posible secreto en el historial");
});
test("SEO: título, descripción, canónica, sitemap y páginas privadas fuera del índice", () => {
  const mapa = leer("sitemap.xml");
  const titulos = completas.map((f) => leer(f).match(/<title>(.+?)<\/title>/)[1]);
  assert.equal(new Set(titulos).size, titulos.length);
  for (const f of completas) {
    const h = leer(f), privada = /name="robots" content="noindex/.test(h);
    assert.equal((h.match(/<h1/g) || []).length, 1, f + " debe tener un h1");
    assert.match(h, /<html lang="es">/); assert.match(h, /name="description" content=".{20,}"/, f);
    if (!privada) { assert.match(h, /rel="canonical"/, f); assert.ok(f === "index.html" || mapa.includes(f), f + " no está en el sitemap"); }
    else assert.ok(!mapa.includes(f), f);
  }
  JSON.parse(leer("manifest.webmanifest"));
});
test("el menú, la portada y el README cuentan los mismos 10 apartados", () => {
  const menu = [...leer("js/ui.js").matchAll(/\{ n: (\d+), id: "\w+", t: "([^"]+)".*?href: "([\w.]+)"/g)].map((m) => [m[1], m[3]]);
  assert.equal(menu.length, 10);
  for (const [n, href] of menu) {
    assert.match(leer("README.md"), new RegExp(`\\| ${n} \\|.*\`${href.replace(".", "\\.")}\``), "README " + href);
    if (n !== "1") assert.match(leer("index.html"), new RegExp(`href="${href.replace(".", "\\.")}"><span class="num">${n}<`), "portada " + href);
  }
});
test("contraste de los textos (WCAG AA, 4,5:1) en claro y oscuro", () => {
  const css = leer("css/estilos.css"), bloque = (i) => Object.fromEntries([...css.slice(css.indexOf(i), css.indexOf("}", css.indexOf(i))).matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  const claro = bloque(":root {"), oscuro = { ...claro, ...bloque('[data-tema="oscuro"] {') };
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const [n, t] of [["claro", claro], ["oscuro", oscuro]]) for (const c of ["texto", "texto-2", "texto-3", "acento-texto", "ambar-texto", "verde", "rojo"]) for (const f of ["bg", "bg-2", "card"]) {
    const k = contraste(t[c], t[f]); assert.ok(k >= 4.5, `${n}: --${c} sobre --${f} = ${k.toFixed(2)}`);
  }
});
test("el service worker guarda archivos que existen y no toca los precios", () => {
  const sw = leer("sw.js"), base = JSON.parse(sw.match(/const BASE = (\[[\s\S]*?\]);/)[1]);
  for (const f of base) assert.ok(existsSync(f), f);
  assert.match(sw, /u\.origin !== location\.origin\) return/);
});
test("privacidad: sigue marcada como borrador mientras falten datos, y nombra todos los servicios externos", () => {
  const h = leer("privacidad.html"), pendientes = h.match(/class="pendiente">\[PENDIENTE/g) || [];
  assert.ok(!pendientes.length || /Borrador sin validez legal/.test(h));
  const nombres = { "energia.serviciosmin.gob.es": "Ministerio", "sedeaplicaciones.minetur.gob.es": "Ministerio", "router.project-osrm.org": "OSRM", "nominatim.openstreetmap.org": "Nominatim", "photon.komoot.io": "Photon", "ipwho.is": "ipwho.is", "get.geojs.io": "GeoJS", "ipapi.co": "ipapi.co",
    "tiles.openfreemap.org": "OpenFreeMap", "server.arcgisonline.com": "Esri", "cdn.jsdelivr.net": "jsDelivr", "unpkg.com": "unpkg", "*.supabase.co": "Supabase", "www.google.com": "Google", "maps.google.com": "Google", "*.gstatic.com": "Google" };
  for (const f of completas) for (const [, host] of leer(f).match(/Content-Security-Policy" content="([^"]+)/)[1].matchAll(/https:\/\/([^\s;/]+)/g)) {
    assert.ok(nombres[host], `${f}: la política de contenido permite ${host} y nadie lo explica`); assert.ok(h.includes(nombres[host]), host + " no figura en privacidad.html");
  }
});
test("la función del servidor y la web usan versiones fijas", () => {
  for (const [, v] of leer("supabase/functions/importar-precios/index.ts").matchAll(/from "(?:npm|jsr):([^"]+)"/g)) assert.match(v, /@\d+\.\d+\.\d+$/);
  const paq = JSON.parse(leer("package.json")).devDependencies, js = leer("js/principal.js") + leer("js/nube.js");
  for (const n of ["leaflet", "maplibre-gl", "@maplibre/maplibre-gl-leaflet"]) assert.ok(js.includes(`${n}@${paq[n]}/`), n); assert.ok(js.includes(`version: "${paq["@supabase/supabase-js"]}"`));
});
