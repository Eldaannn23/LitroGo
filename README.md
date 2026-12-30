# LitroGo

Web para encontrar las gasolineras más cercanas y más baratas de España con los precios oficiales del Ministerio para la Transición Ecológica y el Reto Demográfico (los mismos datos que publica el Geoportal de Gasolineras).

## Estructura: 10 apartados

| # | Apartado | Página | Qué hace |
| --- | --- | --- | --- |
| 1 | Inicio | `index.html` | Búsqueda rápida, oportunidad de ahorro en tu última zona y acceso a todo |
| 2 | Buscador y mapa | `buscador.html` | Dirección o ubicación, combustible, radio, marca, abiertas ahora; orden por precio, cercanía o coste real; radar |
| 3 | Comparador | `comparador.html` | Hasta 4 gasolineras lado a lado, con y sin el coste del viaje |
| 4 | Calculadora de ahorro | `ahorro.html` | Ahorro neto al mes y al año, contando el desvío |
| 5 | Historial y estadísticas | `estadisticas.html` | Evolución y tendencia orientativa, marcas de tu zona y de España |
| 6 | Mis repostajes | `repostajes.html` | Gasto, consumo real y ahorro frente a la media oficial del día |
| 7 | Favoritos | `favoritos.html` | Tus gasolineras con el precio de ahora |
| 8 | Alertas de precios | `alertas.html` | Aviso al llegar a tu precio o ante cualquier bajada |
| 9 | Mi cuenta | `cuenta.html` | Vehículos, preferencias, descarga y borrado de tus datos |
| 10 | Servicios y opiniones | `opiniones.html` | Horario, servicios publicados y valoraciones |

- El mapa ya no es un apartado suelto: está dentro del buscador. `mapa.html` y `herramientas.html` redirigen para que los enlaces antiguos sigan funcionando.
- En tablets y móviles, el botón "Menú" (o "Más" en la barra inferior) muestra los 10 apartados numerados.
- La cabecera, el menú y el pie se generan desde `js/ui.js`, así que se cambian en un solo sitio.

### Código

- `js/calculos.js`: cálculos puros (precios, fechas, coste real, tendencia, consumo). Sin acceso a la página: es lo que prueban los tests unitarios.
- `js/nube.js`: cuentas y sincronización con Supabase.
- `sw.js`: abre la web sin conexión y recibe los avisos con la web cerrada.
- `js/comun.js`: datos del Ministerio, distancias, favoritos, alertas, opiniones, comparador, perfil y tema.
- `js/ui.js`: cabecera, menú y pie.
- `js/principal.js`: buscador y mapa.
- `js/herramientas.js`: el resto de apartados; cada página arranca su parte según `<body data-pagina>`.

## Cómo ponerla en marcha

La ubicación del navegador solo funciona en `https://` o en `localhost`, así que no abras los archivos con doble clic.

En local:

```bash
python3 -m http.server 8080
# abre http://localhost:8080
```

Para publicarla gratis: sube la carpeta a GitHub Pages, Netlify o Cloudflare Pages. No necesita servidor propio ni compilación.

## Fuentes de datos

- Precios: `https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/`. La dirección antigua (`sedeaplicaciones.minetur.gob.es`) se conserva solo como reserva: en diciembre de 2026 responde con error 503.
- Se descargan solo las provincias que toca la búsqueda, no el listado de toda España (12 MB). El listado completo se pide únicamente en "Marcas en toda España".
- Histórico: `.../EstacionesTerrestresHist/FiltroMunicipioProducto/{dd-mm-aaaa}/{IDMunicipio}/{IDProducto}`.
- Direcciones: Photon para las sugerencias y Nominatim para la búsqueda (los dos con datos de OpenStreetMap).

### Cómo se evita enseñar precios viejos

- La copia local vale 30 minutos. Si el Ministerio no responde se usa la última copia de hasta 72 horas, **con un aviso que dice de cuándo es**. Pasado ese tiempo no se enseña nada.
- Si el Ministerio tarda más de 8 segundos y hay copia, se enseña la copia con su aviso y se cambia al llegar lo nuevo.
- Las respuestas incompletas, con muy pocas estaciones, sin fecha o con una fecha imposible, sin hora completa, fuera de 2000–2099 o futura se rechazan. Un precio mal escrito se descarta entero, no se aprovecha a medias.
- Si falla una provincia vecina, el buscador enseña las demás y avisa de que puede faltar alguna gasolinera.
- Las tendencias solo se calculan con 7 días o más de precios oficiales, indican el periodo usado y no se presentan como una previsión segura.

### Distancias

- Las distancias y los tiempos son por carretera, en coche. Por defecto se calculan con OSRM (rutas de OpenStreetMap, gratis y sin clave).
- Para que salgan exactamente las de Google Maps, pon una clave de Google en `GOOGLE_API_KEY` dentro de `js/comun.js`. La clave necesita la "Distance Matrix API" y la "Maps JavaScript API" activadas en Google Cloud. Google regala un cupo mensual y luego cobra por consulta.
- Si la ubicación del navegador es aproximada (pasa mucho en ordenadores sin GPS), la web lo avisa. Puedes escribir tu dirección o arrastrar el punto azul del mapa.

### Mapa

El mapa usa Leaflet con mapas vectoriales de [OpenFreeMap](https://openfreemap.org) (vistas Claro y Oscuro): son gratuitos, sin clave, sin límites y admiten uso comercial. La vista Satélite usa imágenes de Esri. Si los mapas vectoriales no cargan, se usan los de Esri, y si tampoco, un mapa de Google incrustado. No se usan los servidores de OpenStreetMap (tile.openstreetmap.org), porque bloquean este tipo de uso.

## Qué se guarda y dónde

Sin cuenta, todo se queda en el `localStorage` del navegador. Con cuenta (Supabase, ver `supabase/LEEME.md`) se sincronizan perfil, vehículos, favoritos, alertas, repostajes y opiniones.

Las alertas se comprueban al abrir cualquier página y cada media hora mientras siga abierta. Con la web cerrada solo llegan si hay cuenta, el servidor está configurado y la persona ha activado los avisos.

## Antes de abrir la web al público

Esto solo puede hacerlo el responsable de la web:

1. **Completar `privacidad.html`**: busca `[PENDIENTE` (nombre o razón social, NIF, dirección, correo de contacto, región y contratos de Supabase, plazos y edad mínima) y haz que lo revise un profesional. Hasta entonces la página se anuncia como borrador.
2. **Supabase**: el proyecto que figura en `js/config.js` no responde. Hay que crear otro o reactivarlo, seguir `supabase/LEEME.md` y ejecutar `npm run test:supabase`.
3. **Correo**: configurar un servidor SMTP propio. El de Supabase es solo para pruebas y envía muy pocos correos por hora.
4. **Servicios gratuitos**: OSRM, Nominatim y Photon son servidores públicos con límites de uso y sin garantías. Con muchas visitas hace falta un proveedor propio o de pago.

## Seguridad

- GitHub Pages no permite enviar cabeceras, así que no se puede impedir que otra web muestre LitroGo dentro de un marco (`frame-ancestors`). En Netlify o Cloudflare Pages sí: añade `Content-Security-Policy: frame-ancestors 'none'`.
- Ejecuta `npm audit` de vez en cuando: las librerías del navegador también están en `package.json`, así que avisa si una tiene un fallo conocido. Al cambiar una versión hay que cambiar su firma en el código y su ruta en la CSP.

- Todas las páginas llevan una política de contenido (CSP) sin scripts en línea. Las librerías externas tienen versión fija y firma SRI.
- Si activas `GOOGLE_API_KEY`, añade `https://maps.googleapis.com` a `script-src`, `connect-src` e `img-src` de la CSP de `buscador.html`, y limita la clave a tu dominio.
- Los permisos de la base de datos están en `supabase/migraciones/` y se prueban con usuarios distintos en `pruebas/base-datos.test.mjs`.

## Pruebas

Hace falta Node 22 o posterior y Google Chrome. La web no necesita nada de esto para funcionar. El último resultado de cada una está en [`pruebas/RESULTADOS.md`](pruebas/RESULTADOS.md), que escribe `pruebas/informe.mjs` y separa lo ejecutado en un ordenador, en GitHub y contra servicios reales.

```bash
npm install
npm test
```

`npm test` no usa internet: todo lo externo se simula y las librerías salen de `node_modules`.

| Archivo | Qué comprueba |
| --- | --- |
| `unitarias` | Cálculos, fechas imposibles, cambios de hora, horarios (también en Canarias), tendencias |
| `estatico` | Enlaces, archivos, etiquetas, SEO y contraste |
| `seguridad` | Secretos (también en el historial), CSP, firmas de las librerías, clave pública, servicios declarados en la política de privacidad y flujos de GitHub |
| `base-datos` | Migraciones, permisos, RLS, límites e importación de todo o nada, en un PostgreSQL embebido (PGlite) |
| `importacion` | Cada forma de que una importación llegue mal: lotes que faltan, sobran o se repiten, cuentas que no cuadran y fechas imposibles |
| `funcion-importar` | La Edge Function real, con Deno, y fallos provocados en cada paso de la importación |
| `avisos` | Avisos push desde la función: caducados, averiados y repetidos (servicio de avisos simulado) |
| `turnos` | Avisos sin repetir: dos ejecuciones durante más de diez minutos con el reloj controlado, turnos perdidos, cortes y servicios que no contestan |
| `programar` | `programar_importacion.sql` con las extensiones simuladas: valores mal puestos, secreto distinto, función que falla o no contesta, primera instalación, repetición y cambio de secreto |
| `informe` | Que `RESULTADOS.md` no pueda dar por aprobada una prueba omitida, fallida, sin ejecutar, a medias, filtrada con argumentos o de otro código; y el service worker al recibir avisos |
| `cuentas` | Registro, entrada, salida y recuperación de contraseña en Chrome (servidor de cuentas simulado) |
| `sincronizacion` | Dos dispositivos y dos cuentas con la librería oficial de Supabase (servidor simulado con las mismas políticas) |
| `web` | Las páginas en Chrome, con fallos provocados en cada servicio externo |
| `revision` | Fallos encontrados al revisar juntos los PR 1 y 2 |
| `cola` | La fila de sincronización: peticiones de más de 30 s, dos pestañas, cambios de cuenta, cortes, reintentos y respuestas que llegan tarde |
| `auditoria` | Fallos de la auditoría final: fechas y precios iguales en la web y el servidor, topes, historial y programación |
| `recuperacion` | Avisos que el navegador cancela o cambia, ubicaciones que llegan después de escribir una dirección el globo del mapa cuando llegan las rutas, y datos guardados dañados |
| `guion-supabase` | Que el guion para un Supabase real funciona, contra el simulador |

Para repetir las de la web en otra fecha, por ejemplo la noche del cambio de hora: `RELOJ=2026-10-25T00:30:00Z npm run test:web`.

Las que necesitan internet están en `pruebas/con-internet/` y se lanzan aparte. Si un servicio externo está caído, la prueba sale como **omitida** y con el motivo, no como aprobada:

| Orden | Qué comprueba |
| --- | --- |
| `npm run test:api` | Ministerio, Photon y OSRM reales. Por separado: `test:ministerio`, `test:photon` y `test:osrm` |
| `npm run test:importacion` | La lista real del Ministerio importada con la función real: precio a precio contra lo que lee la web, tres veces a la vez, con listas cortadas y con un error de PostgreSQL a mitad de la publicación |
| `npm run test:push` | Un aviso real por el servicio de Google a un Chrome temporal, en cuatro partes: registro, recepción, suscripción caducada y renovación. Dice si falla el navegador, Google o LitroGo; si Google rechaza el envío por cómo lo hace LitroGo (claves, firma), es un fallo. Las claves se crean en cada ejecución y no se guardan |
| `npm run test:publicada` | La web publicada en GitHub Pages |
| `npm run test:postgres` | Migraciones, permisos y varias importaciones a la vez, en un PostgreSQL desechable: `PG_PRUEBAS=postgres://… npm run test:postgres` |
| `npm run test:extensiones` | Migraciones y programación en la base de datos oficial de Supabase (`supabase/postgres`), con `pg_cron`, `pg_net` y Vault de verdad. Necesita Docker; se ejecuta en GitHub. No es un proyecto de Supabase |
| `npm run test:supabase` | Un proyecto **real** de Supabase, de pruebas y sin cuentas de nadie. Sin credenciales no se ejecuta (ver `supabase/LEEME.md`) |

### En GitHub

**Obligatorias** (`pruebas.yml`, en cada Pull Request y al cambiar `main`): `npm test`, tipos, enlaces y archivos, seguridad, `npm audit`, migraciones con permisos y concurrencia en PostgreSQL 15, 17 y 18, y la programación en la base oficial de Supabase 15 y 17. No usan claves ni servicios externos. Solo sale en verde lo aprobado: una prueba fallida, omitida, cancelada o sin ejecutar pone el trabajo en rojo.

**Con servicios reales** (`servicios-externos.yml`, a mano, los lunes y en las ramas `comprobar/…`; no se lanzan en los Pull Request). Ministerio, Photon, OSRM, importación real, Google FCM y web publicada: cada uno es una llamada independiente a `servicio.yml`, con su propio resultado, así que da igual cuál termine antes. Dentro hay dos trabajos:

- *Ejecutar (no certifica)*: sale en rojo si el servicio responde y algo falla. En verde solo quiere decir que no hay fallos.
- *Comprobado*: solo se ejecuta si todas las pruebas de ese servicio se han ejecutado y están aprobadas. En gris significa **NO COMPROBADA**, y el resumen dice por qué.

El Ministerio sale siempre como NO COMPROBADA en GitHub: su servidor solo admite conexiones desde la Unión Europea y GitHub ejecuta en Estados Unidos. Para comprobarlo de verdad, lanza `npm run test:ministerio` y `npm run test:importacion` en un ordenador en España.

**El informe** (`RESULTADOS.md`, solo en los Pull Request): se comprueba que es del código que se va a fusionar, con una huella de todos los archivos, y que dice exactamente lo mismo que su detalle. Si cambias algo después de escribirlo, sale en rojo hasta que se repitan las pruebas:

```bash
git push origin HEAD:refs/heads/comprobar/informe      # GitHub prueba este código sin tocar el PR
node pruebas/informe.mjs ejecutar salidas npm          # en tu ordenador: una clave cada vez (npm, tipos, enl, seg, pg17...)
node pruebas/informe.mjs github salidas 123 456        # los números de las ejecuciones de GitHub, cuando terminen
node pruebas/informe.mjs escribir salidas              # lo que falte sale como NO EJECUTADA
git push origin --delete comprobar/informe
```

`ejecutar` solo lanza la orden exacta de esa clave, sin argumentos y con el entorno limpio: así no se puede contar como completa una ejecución con pruebas filtradas. Además comprueba que en la salida están todas las pruebas de sus archivos.

**Un proyecto real de Supabase** (`supabase-real.yml`): solo a mano y con sus secretos. Sin ellos sale en rojo.

El botón para lanzar a mano los servicios reales y la de Supabase aparece cuando esos archivos están en `main`.

## Logo

En `img/` están el logo horizontal (`litrogo-logo.svg`), su versión para fondo oscuro (`litrogo-logo-oscuro.svg`), el icono (`litrogo-icono.svg`, y en PNG de 512, 192, 180 y 32 px) y una lámina de presentación. El texto del logo está convertido a trazados, así que se ve igual en cualquier ordenador.

Colores de marca: negro carbón #0B0F0E, verde #00E08A y verde oscuro #00A862 (para texto sobre blanco).

## Diseño

- Identidad verde y negra (variables en `css/estilos.css`) con **modo claro y oscuro**. Al entrar se usa el modo del sistema; el botón de la cabecera lo cambia y lo recuerda.
- En el móvil, el menú pasa a una barra inferior y los resultados se pueden ver como **lista** o como **mapa**. Al tocar una gasolinera se abre el mapa centrado en ella.
- El mapa empieza en la capa "Oscuro" o "Claro" según el tema, salvo que el usuario haya elegido otra.
- Las animaciones son suaves y se desactivan si el sistema tiene activado "reducir movimiento".
