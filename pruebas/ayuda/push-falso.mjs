// Sustituye a web-push en las pruebas sin internet: apunta los envíos y responde lo que se le diga.
export default {
  setVapidDetails() {},
  async sendNotification(sub, texto) {
    const r = await fetch(Deno.env.get("PUSH_FALSO"), { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint, texto: JSON.parse(texto) }) });
    await r.body?.cancel();
    if (!r.ok) throw Object.assign(new Error("push " + r.status), { statusCode: r.status });
  },
};
