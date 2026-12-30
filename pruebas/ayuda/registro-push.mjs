/** Lee el registro interno de Chrome y dice quién ha fallado al registrar los avisos: el navegador, la red o Google. */
export function culpable({ como, dato = "" }, registro) {
  const rechazos = [...registro.matchAll(/Registration response error message: (\S+)/g)].map((m) => m[1]);
  const esperas = [...registro.matchAll(/Delaying GCM registration of app: \S+ for (\d+) milliseconds/g)].map((m) => Math.round(m[1] / 1000) + " s");
  const red = registro.match(/net::ERR_\w+|HTTP response code not OK: \d+|URL fetching failed[^\r\n]*/)?.[0];
  const google = rechazos.length ? `Google ha rechazado el registro ${rechazos.length} ${rechazos.length === 1 ? "vez" : "veces"} (${[...new Set(rechazos)].join(", ")})${esperas.length ? "; Chrome espera " + esperas.join(" y ") + " antes de repetirlo" : ""}` : "";
  if (como === "ok") return google ? google + ", y después lo ha aceptado" : /wrong_secret/.test(registro) ? "Google ha rechazado una conexión con la identidad recién creada; Chrome la ha repetido" : "sin incidencias";
  if (google) return "fallo de Google (FCM): " + google;
  if (/NotAllowedError|NotSupportedError|InvalidStateError/.test(dato)) return "fallo del navegador: " + dato;
  if (red) return "no se llega al servicio de Google: " + red;
  return `fallo del navegador: ${dato || "no contesta"}, y su registro no menciona ningún error de Google`;
}
/** Por qué no ha salido un aviso, según el registro de la función. "deFuera": el servicio de avisos no está disponible o no conoce aún la suscripción.
    Lo demás (sin intento, claves o petición rechazadas: 400, 401, 403, 413…) es un fallo de LitroGo y la prueba tiene que fallar. */
export function rechazo(registro) {
  const l = [...registro.matchAll(/^push: ([\wáéíóúñ]+):? ?(.*?)\r?$/gm)].at(-1); if (!l) return { deFuera: false, porque: "LitroGo no ha intentado enviar nada" };
  const [porque, como, dato] = l, st = Number(dato);
  return { deFuera: como === "incierto" || (como === "caducado" && [404, 410].includes(st)) || (como === "rechazado" && (st === 429 || st >= 500 || /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|E(HOST|NET)UNREACH)/.test(dato))), porque };
}
