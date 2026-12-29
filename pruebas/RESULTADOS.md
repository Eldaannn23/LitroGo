# Resultados de las pruebas

<!-- generado -->
Código probado: commit `e8226346a8fa78d0d4a8ede6adba6e310006f7ac`, el 29 de diciembre de 2026, en Windows con Node 26.14.0 y Google Chrome. Tabla y detalle generados por `pruebas/informe.mjs`.

| Orden | Resultado | Real o simulado |
| --- | --- | --- |
| `npm ci` | **NO EJECUTADA** | En una copia limpia |
| `npm test` | **NO EJECUTADA** | **Simulado**: Supabase, Ministerio y mapas, sin salida a internet. Chrome, Deno y el código son los de verdad |
| `npm run test:tipos` | **NO EJECUTADA** | Tipos de la Edge Function |
| `npm run test:postgres (PostgreSQL 15)` | **NO EJECUTADA** | PostgreSQL **real**, varias conexiones a la vez. **No es Supabase** |
| `npm run test:postgres (PostgreSQL 17)` | **NO EJECUTADA** | Igual |
| `npm run test:postgres (PostgreSQL 18)` | **NO EJECUTADA** | Igual |
| `npm audit` | **NO EJECUTADA** | Fallos conocidos en las librerías |
| `RELOJ=2026-10-25T00:30:00Z npm run test:web` | **NO EJECUTADA** | La hora repetida de octubre. Servicios simulados |
| `RELOJ=2026-03-29T01:00:30Z npm run test:web` | **NO EJECUTADA** | Recién saltada la hora de marzo. Servicios simulados |
| `npm run test:api` | **NO EJECUTADA** | Ministerio, Photon y OSRM **reales** |
| `npm run test:importacion` | **NO EJECUTADA** | Lista **real** del Ministerio y función real en PostgreSQL 17 **real**. No es Supabase |
| `npm run test:push` | **NO EJECUTADA** | Aviso **real** por Google (FCM) a un Chrome temporal; la base de datos es simulada |
| `PUBLICADA=http://localhost… npm run test:publicada` | **NO EJECUTADA** | Esta rama servida **en local**, con los servicios **reales** |
| `npm run test:publicada` | **NO EJECUTADA** | La web **publicada hoy**, que es la de `main`, sin nada de estos PR |
| `npm run test:extensiones` | **NO EJECUTADA** | Base oficial de Supabase con pg_cron, pg_net y Vault. Aquí no hay Docker: se ejecuta en GitHub (pestaña *Checks* del PR) |
| `npm run test:supabase` | **NO EJECUTADA** | Un proyecto **real** de Supabase |

## Detalle

<!-- fin -->

## Fallos corregidos en la fase 5

| Fallo | Prueba |
| --- | --- |
| Un combustible desconocido o un precio nulo, escrito como texto o fuera de rango se detectaba a mitad de la publicación (se deshacía, pero sin decir qué dato era), y un precio enviado como texto se aceptaba. Ahora se revisa todo antes de escribir | `importacion`, `postgres/concurrencia` |
| El turno de los avisos duraba 10 minutos y no se renovaba: una ejecución lenta seguía enviando cuando ya había entrado otra | `turnos` |
| Un turno caducado mientras se esperaba a otra consulta se daba por renovado (solo se veía con PostgreSQL real) | `postgres/concurrencia` |
| Un servicio de avisos que contesta a cuentagotas dejaba la función esperando sin fin | `turnos` |
| `programar_importacion.sql` activaba extensiones y programaba sin saber si el secreto era el de la función | `programar`, `extensiones/programar` |
| Los avisos ponían €/L en los combustibles que se venden por kilo | `turnos` |
| Una segunda bajada de precio sustituía al aviso anterior sin volver a sonar | `informe` |
| La prueba de avisos se rendía a los 25 s y no decía por qué. En un Chrome recién creado, Google a veces rechaza el primer registro (`PHONE_REGISTRATION_ERROR`) y Chrome espera unos 20 s antes de repetirlo | `con-internet/push`, `informe` |
| El informe de la fase 4 daba los avisos reales por aprobados cuando la última ejecución estaba omitida. Ahora la tabla se genera de las salidas | `informe` |
| Al clonar en Windows, los archivos cambiaban de saltos de línea y fallaba una prueba | `seguridad` |

## Fallos reproducidos en la fase 4 (auditoría final)

Cada prueba fallaba con el código de la fase 3 y pasa con el corregido.

| Fallo | Prueba |
| --- | --- |
| Una petición de más de 30 s seguía viva mientras empezaba la siguiente, y un cambio viejo ganaba a uno nuevo | `cola` |
| Al cambiar de cuenta, lo pendiente de la anterior se subía a la nueva | `cola` |
| Dos pestañas escribían a la vez; se perdían borrados hechos antes de cargar la librería; salir perdía datos sin avisar y dejaba preferencias | `cola` |
| El año `0026` se leía como 1926 y la web y el servidor no aceptaban las mismas fechas | `auditoria`, `funcion-importar` |
| `1,5abc` se leía como 1,5 y `1.450,5` como 1,45 | `auditoria` |
| Con una estación repetida, la web y el servidor se quedaban con una distinta | `auditoria` |
| Se perdían 7 de los 8 precios de hidrógeno (pasan de 9,99 € el kilo) | `auditoria` |
| Un precio corregido con la misma fecha no se corregía en el historial | `auditoria` |
| Si se perdía la respuesta al publicar, una importación buena constaba como fallida y no se enviaban avisos | `funcion-importar` |
| Las importaciones abandonadas se borraban sin dejar rastro | `auditoria` |
| Dos ejecuciones a la vez podían mandar el mismo aviso dos veces | `avisos` |
| Un dispositivo recién registrado se borraba si Google aún no lo conocía | `avisos` |
| El tope de repostajes y el de reportes se saltaban con peticiones simultáneas; las alertas cumplidas no tenían tope | `postgres/concurrencia`, `auditoria` |
| Programar la importación con los datos sin rellenar no daba error, y repetirla fallaba | `auditoria` |
| Un doble clic creaba dos alertas iguales | `web` |
| Sin conexión, una página no visitada enseñaba la portada | `web` |
| Títulos que saltaban un nivel, tablas que no se movían con el teclado, textos con poco contraste y un campo sin foco visible | `web`, `estatico` |

## En GitHub

Lo que allí se ejecuta y aquí no:

- **Programación con `pg_cron`, `pg_net` y Vault**, en la base oficial de Supabase 15.20 y 17.12: 5 aprobadas en cada una. Incluye las migraciones con el rol `postgres`, la primera instalación, la segunda ejecución, un secreto distinto y una importación lanzada por `pg_cron`. Es su base de datos, **no un proyecto de Supabase**.
- **Avisos push reales**: 4 aprobadas en Linux.
- **Los dos trabajos del Ministerio salen en rojo**: su servidor no acepta conexiones desde GitHub (también falla con `curl`). El servicio de reserva contesta 503, allí y aquí. Desde este ordenador, en España, las dos pruebas se ejecutan de verdad (tabla de arriba).

## No comprobado

- **Un proyecto real de Supabase**: su API, Auth, los correos, los límites de la Edge Function y **si el Ministerio acepta sus conexiones**. Falta un proyecto y sus claves.
- **La web publicada con esta versión**: GitHub Pages sirve `main`, que no se ha tocado.
- Chrome en un móvil o una tableta físicos: se ha usado Chrome de escritorio con esos tamaños de pantalla.
- Avisos en Firefox, Safari y Edge.
- Comportamiento con muchas visitas a la vez.
- La política de privacidad: le faltan los datos del responsable y la revisión de un profesional.

Aparte, una revisión puntual con axe-core en las 12 páginas, en 360 y 1440 px, claro y oscuro: ningún problema detectado. No sustituye a una revisión con personas.
