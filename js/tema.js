/* Pone el tema antes de pintar la página, para que no parpadee. Va en <head>, sin defer. */
(() => {
  let t = null;
  try { t = JSON.parse(localStorage.getItem("gr_tema")); } catch {}
  if (t !== "claro" && t !== "oscuro") t = matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
  document.documentElement.dataset.tema = t;
})();
