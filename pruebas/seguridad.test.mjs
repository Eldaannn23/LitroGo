// Seguridad del código publicado: secretos, política de contenido, firmas, versiones y servicios declarados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

process.chdir(new URL("..", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
const leer = (f) => readFileSync(f, "utf8");
const paginas = readdirSync(".").filter((f) => f.endsWith(".html"));
const completas = paginas.filter((f) => !["mapa.html", "herramientas.html", "404.html"].includes(f));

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
test("js/config.js solo lleva claves públicas", () => {
  const c = leer("js/config.js"), clave = c.match(/SUPABASE_PUBLISHABLE_KEY: "([^"]*)"/)[1];
  assert.ok(!clave || /^sb_publishable_/.test(clave) || JSON.parse(Buffer.from(clave.split(".")[1] || "", "base64url").toString() || "{}").role === "anon", "la clave no es la pública");
  assert.doesNotMatch(c, /sb_secret_[A-Za-z0-9]|VAPID_PRIVATE|CRON_SECRET/);
});
test("las librerías externas llevan la firma del archivo exacto que se ha probado", () => {
  const js = leer("js/principal.js") + leer("js/nube.js"), firmas = new Set([...js.matchAll(/sha384-[A-Za-z0-9+/=]{64}/g)].map((m) => m[0])), archivos = ["leaflet/dist/leaflet.js", "leaflet/dist/leaflet.css", "maplibre-gl/dist/maplibre-gl.js", "maplibre-gl/dist/maplibre-gl.css", "@maplibre/maplibre-gl-leaflet/leaflet-maplibre-gl.js", "@supabase/supabase-js/dist/umd/supabase.js"];
  assert.equal(firmas.size, archivos.length); for (const a of archivos) assert.ok(firmas.has("sha384-" + createHash("sha384").update(readFileSync("node_modules/" + a)).digest("base64")), a);
});
test("los flujos de GitHub: solo lectura, acciones fijadas y sin secretos en los de los PR", () => {
  for (const f of readdirSync(".github/workflows")) {
    const y = leer(".github/workflows/" + f); assert.match(y, /^permissions:\n {2}contents: read$/m, f); assert.doesNotMatch(y, /pull_request_target|: write/, f);
    for (const [, u] of y.matchAll(/uses: (\S+)/g)) assert.match(u, /@[0-9a-f]{40}$|^\.\/\.github\/workflows\/servicio\.yml$/, f + ": " + u);
    if (/^ {2}pull_request:/m.test(y)) assert.doesNotMatch(y, /secrets\./, f);
  }
});
