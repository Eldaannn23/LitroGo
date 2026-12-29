/* Enlaces antiguos: mapa.html y herramientas.html#apartado */
(() => {
  if (/mapa\.html$/.test(location.pathname)) { const p = new URLSearchParams(location.search); p.set("vista", "mapa"); location.replace("buscador.html?" + p); return; }
  const a = { calculadora: "ahorro", favoritos: "favoritos", historial: "estadisticas", alertas: "alertas", opiniones: "opiniones" }[location.hash.slice(1)] || "ahorro";
  location.replace(a + ".html" + location.search);
})();
