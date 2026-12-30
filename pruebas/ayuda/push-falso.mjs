// Sustituye a web-push en las pruebas sin internet: en vez de cifrar y firmar, manda el texto al servicio de avisos de prueba.
// El envío en sí (tiempos, cortes, respuestas) es el de verdad: mandarPush(), en la función.
export default {
  setVapidDetails() {},
  generateRequestDetails(sub, texto, op) {
    if (!/^[\w-]{1,32}$/.test(op.topic)) throw new Error("topic no válido: " + op.topic); // web-push hace la misma comprobación
    const body = JSON.stringify({ endpoint: sub.endpoint, topic: op.topic, texto: JSON.parse(texto) });
    return { endpoint: Deno.env.get("PUSH_FALSO"), method: "POST", headers: { "Content-Length": new TextEncoder().encode(body).length }, body };
  },
};
