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
- Las respuestas incompletas, sin fecha o con muy pocas estaciones se rechazan.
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

## Seguridad

- Todas las páginas llevan una política de contenido (CSP) sin scripts en línea. Las librerías externas tienen versión fija y firma SRI.
- Si activas `GOOGLE_API_KEY`, añade `https://maps.googleapis.com` a `script-src`, `connect-src` e `img-src` de la CSP de `buscador.html`, y limita la clave a tu dominio.
- Los permisos de la base de datos están en `supabase/migraciones/` y se prueban con usuarios distintos en `pruebas/base-datos.test.mjs`.

## Pruebas

Hace falta Node 22 o posterior y Google Chrome. La web no necesita nada de esto para funcionar.

```bash
npm install
npm test
```

| Archivo | Qué comprueba |
| --- | --- |
| `unitarias` | Cálculos, fechas, horarios, tendencias |
| `estatico` | Enlaces, etiquetas, secretos, CSP, SEO, contraste |
| `base-datos` | Migraciones, permisos y RLS en un PostgreSQL embebido (PGlite) |
| `funcion-importar` | La Edge Function real, ejecutada con Deno |
| `sincronizacion` | Dos dispositivos y dos cuentas con la librería oficial de Supabase, contra un servidor de pruebas con las mismas políticas |
| `web` | Las páginas en Chrome, con las respuestas externas simuladas para provocar fallos |
| `api-real` | Los servicios reales del Ministerio, Photon y OSRM (necesita internet) |

## Logo

En `img/` están el logo horizontal (`litrogo-logo.svg`), su versión para fondo oscuro (`litrogo-logo-oscuro.svg`), el icono (`litrogo-icono.svg`, y en PNG de 512, 192, 180 y 32 px) y una lámina de presentación. El texto del logo está convertido a trazados, así que se ve igual en cualquier ordenador.

Colores de marca: negro carbón #0B0F0E, verde #00E08A y verde oscuro #00A862 (para texto sobre blanco).

## Diseño

- Identidad verde y negra (variables en `css/estilos.css`) con **modo claro y oscuro**. Al entrar se usa el modo del sistema; el botón de la cabecera lo cambia y lo recuerda.
- En el móvil, el menú pasa a una barra inferior y los resultados se pueden ver como **lista** o como **mapa**. Al tocar una gasolinera se abre el mapa centrado en ella.
- El mapa empieza en la capa "Oscuro" o "Claro" según el tema, salvo que el usuario haya elegido otra.
- Las animaciones son suaves y se desactivan si el sistema tiene activado "reducir movimiento".
