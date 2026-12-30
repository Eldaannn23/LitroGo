# Resultados de las pruebas

<!-- generado -->
Código probado: commit `cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664`

Huella del código: `968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9`

El commit que añade este informe es posterior y solo cambia este archivo. La huella lo demuestra: es la de todos los demás archivos, cada resultado la lleva, y GitHub la compara en cada PR (`npm run test:informe`). Todo lo que hay hasta «fin de la parte generada» lo escribe `pruebas/informe.mjs`.

**Aprobada** quiere decir que se han ejecutado todas sus pruebas y ninguna ha fallado ni se ha omitido. **NO COMPROBADA**: alguna se ha omitido, normalmente porque el servicio no responde desde ahí. **FALLIDA**: alguna ha fallado. **NO EJECUTADA**: no hay ningún resultado.

## 1. Ejecutadas en este ordenador

| Orden | Resultado | Entorno | Fecha (UTC) | Commit | Real o simulado |
| --- | --- | --- | --- | --- | --- |
| `npm ci` | **Aprobada**: termina bien | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:15 | `cfadcbc` | Instalación en una copia limpia |
| `npm test` | **Aprobada**: 230 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:15 | `cfadcbc` | **Simulado**: Supabase, Ministerio y mapas, sin salida a internet. Chrome, Deno y el código son los de verdad |
| `npm run test:tipos` | **Aprobada**: termina bien | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:15 | `cfadcbc` | Tipos de la Edge Function |
| `npm run test:enlaces` | **Aprobada**: 7 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:15 | `cfadcbc` | Enlaces, archivos y textos |
| `npm run test:seguridad` | **Aprobada**: 7 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:15 | `cfadcbc` | Secretos, versiones, firmas y flujos de GitHub |
| `npm run test:postgres` (PostgreSQL 15) | **Aprobada**: 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:15 | `cfadcbc` | PostgreSQL **real**, con varias conexiones a la vez. **No es Supabase** |
| `npm run test:postgres` (PostgreSQL 17) | **Aprobada**: 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:18 | `cfadcbc` | PostgreSQL **real**, con varias conexiones a la vez. **No es Supabase** |
| `npm run test:postgres` (PostgreSQL 18) | **Aprobada**: 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:18 | `cfadcbc` | PostgreSQL **real**, con varias conexiones a la vez. **No es Supabase** |
| `npm audit` | **Aprobada**: 0 vulnerabilidades | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:18 | `cfadcbc` | Busca fallos conocidos en las librerías. Se consulta en internet: vale para el día de la prueba |
| `npm run test:web` (2026-10-25T00:30:00Z) | **Aprobada**: 43 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:19 | `cfadcbc` | La hora repetida de octubre. Servicios simulados |
| `npm run test:web` (2026-03-29T01:00:30Z) | **Aprobada**: 43 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | Windows 10.0.26300, Node 26.14.0 | 2026-12-30 11:20 | `cfadcbc` | Recién saltada la hora de marzo. Servicios simulados |

## 2. Ejecutadas en GitHub Actions

| Orden | Resultado | Entorno | Fecha (UTC) | Commit | Real o simulado |
| --- | --- | --- | --- | --- | --- |
| `npm test` | **Aprobada**: 230 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | Lo mismo que en local, en Linux |
| `npm run test:tipos` | **Aprobada**: termina bien | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | Tipos de la Edge Function |
| `npm run test:enlaces` | **Aprobada**: 7 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | Enlaces, archivos y textos |
| `npm run test:seguridad` | **Aprobada**: 7 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | Secretos, versiones, firmas y flujos |
| `npm audit` | **Aprobada**: 0 vulnerabilidades | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | Fallos conocidos en las librerías |
| `npm run test:postgres` (PostgreSQL 15) | **Aprobada**: 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | PostgreSQL **real**. **No es Supabase** |
| `npm run test:postgres` (PostgreSQL 17) | **Aprobada**: 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | PostgreSQL **real**. **No es Supabase** |
| `npm run test:postgres` (PostgreSQL 18) | **Aprobada**: 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | PostgreSQL **real**. **No es Supabase** |
| `npm run test:extensiones` (base de Supabase 15.20.0.013) | **Aprobada**: 10 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | Base de datos oficial de Supabase con `pg_cron`, `pg_net` y Vault **reales**. No es un proyecto de Supabase |
| `npm run test:extensiones` (base de Supabase 17.12.0.013) | **Aprobada**: 10 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas | [GitHub Actions, ubuntu-24.04](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363) | 2026-12-30 11:15 | `cfadcbc` | Base de datos oficial de Supabase con `pg_cron`, `pg_net` y Vault **reales**. No es un proyecto de Supabase |

## 3. Contra servicios externos reales

| Servicio | En este ordenador, en España | En GitHub, en Estados Unidos | Qué es |
| --- | --- | --- | --- |
| Ministerio | **Aprobada**: 2 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:16 · `cfadcbc` | **NO COMPROBADA**: 0 aprobadas, 0 fallidas, 2 omitidas, 0 canceladas · 2026-12-30 11:15 · `cfadcbc` · [GitHub](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462308) | `npm run test:ministerio`. La lista de precios **real** |
| Photon | **Aprobada**: 1 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:16 · `cfadcbc` | **Aprobada**: 1 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:15 · `cfadcbc` · [GitHub](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462308) | `npm run test:photon`. Buscador de direcciones **real** |
| OSRM | **Aprobada**: 1 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:16 · `cfadcbc` | **Aprobada**: 1 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:15 · `cfadcbc` · [GitHub](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462308) | `npm run test:osrm`. Distancias por carretera **reales** |
| Importación real | **Aprobada**: 2 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:19 · `cfadcbc` | **NO COMPROBADA**: 0 aprobadas, 0 fallidas, 2 omitidas, 0 canceladas · 2026-12-30 11:15 · `cfadcbc` · [GitHub](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462308) | `npm run test:importacion` (PostgreSQL 17). La lista **real** del Ministerio con la función real, en PostgreSQL. **No es Supabase** |
| Google FCM | **Aprobada**: 4 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:19 · `cfadcbc` | **Aprobada**: 4 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:15 · `cfadcbc` · [GitHub](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462308) | `npm run test:push`. Un aviso **real** a un Chrome temporal; la base de datos es simulada |
| Web publicada | **NO COMPROBADA**: 4 aprobadas, 0 fallidas, 1 omitidas, 0 canceladas · 2026-12-30 11:17 · `cfadcbc` | **NO COMPROBADA**: 1 aprobadas, 0 fallidas, 4 omitidas, 0 canceladas · 2026-12-30 11:15 · `cfadcbc` · [GitHub](https://github.com/Eldaannn23/LitroGo/actions/runs/52738462308) | `npm run test:publicada`. La web **publicada hoy**, que es la de `main`: no lleva esta rama hasta que se fusione |
| Esta rama, servida en local | **Aprobada**: 5 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · 2026-12-30 11:20 · `cfadcbc` | No se lanza ahí | `npm run test:publicada` (PUBLICADA=http://localhost…). Las páginas de esta rama con los servicios **reales** |
| Supabase real | **NO EJECUTADA**: 0 aprobadas, 0 fallidas, 8 omitidas, 0 canceladas · 2026-12-30 11:18 · `cfadcbc` | No se lanza ahí | `npm run test:supabase`. Un proyecto **real** de Supabase: su API, Auth y permisos |

Qué servicios han respondido de verdad:

- **Ministerio**: ha respondido y se ha comprobado entero en este ordenador.
- **Photon**: ha respondido y se ha comprobado entero en este ordenador y en GitHub.
- **OSRM**: ha respondido y se ha comprobado entero en este ordenador y en GitHub.
- **Importación real**: ha respondido y se ha comprobado entero en este ordenador.
- **Google FCM**: ha respondido y se ha comprobado entero en este ordenador y en GitHub.
- **Web publicada**: solo en parte (en este ordenador y en GitHub): **no está comprobado**.
- **Supabase real**: **no se ha comprobado en ningún sitio**.

## 4. No ejecutadas

- **Supabase real**, en este ordenador: **NO EJECUTADA**: 0 aprobadas, 0 fallidas, 8 omitidas, 0 canceladas. **No está aprobada en ningún sitio.**

## 5. No comprobadas

- **Web publicada**, en este ordenador: **NO COMPROBADA**: 4 aprobadas, 0 fallidas, 1 omitidas, 0 canceladas. **No está aprobada en ningún sitio.**
- **Ministerio**, en GitHub: **NO COMPROBADA**: 0 aprobadas, 0 fallidas, 2 omitidas, 0 canceladas. Sí está aprobada en este ordenador.
- **Importación real**, en GitHub: **NO COMPROBADA**: 0 aprobadas, 0 fallidas, 2 omitidas, 0 canceladas. Sí está aprobada en este ordenador.
- **Web publicada**, en GitHub: **NO COMPROBADA**: 1 aprobadas, 0 fallidas, 4 omitidas, 0 canceladas. **No está aprobada en ningún sitio.**

## 6. Fallidas o canceladas

Ninguna.

## Detalle

### Local ci

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm ci
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:15:24.475Z
found 0 vulnerabilities
SALIDA 0
```

### Local npm

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm test
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:15:29.641Z
✔ fechas: el año también tiene que ser el recibido (0026 no es 1926 ni 2026)
✔ fechas: la web y el servidor dicen siempre lo mismo, también en todos los cambios de hora de 2000 a 2099
✔ precios: decimales exactos y nada de aprovechar un número a medias; igual en la web y en el servidor
✔ una estación repetida: la web se queda con la primera, como el servidor
✔ corrección de un precio con la misma fecha: el historial se queda con el bueno
✔ el hidrógeno (de 10 a 25 € el kilo) también se importa; un litro a 19,99 € sigue sin valer
✔ una importación abandonada queda apuntada en el registro y se limpia sola
✔ alertas: marcarlas como cumplidas no permite guardar infinitas
✔ alertas: el alta lleva su identificador, y repetirla no la duplica ni deja usar la de otro
✔ turno de avisos: uno a la vez, caduca solo y no lo suelta quien no lo tiene
✔ vehículos: la fecha del último cambio la pone el servidor
✔ la migración de la auditoría se puede repetir sin perder datos
✔ avisa a quien toca, retira suscripciones caducadas y no da por avisado a quien no lo recibió
✔ un dispositivo recién registrado no se borra porque el servicio de avisos aún no lo conozca
✔ muchas alertas sin dispositivo no tapan las que sí hay que avisar
✔ dos ejecuciones a la vez no mandan el mismo aviso dos veces, y un turno abandonado no los para para siempre
✔ permisos EXECUTE de todas las funciones de public
✔ todas las tablas tienen RLS y anon no puede escribir en ninguna
✔ las funciones del servidor rechazan a visitantes y usuarios
✔ lo que se cree en el futuro nace cerrado
✔ un usuario no ve, modifica ni borra datos de otro
✔ nadie se hace premium ni cambia precios desde el navegador
✔ inyección SQL: los parámetros se tratan como datos
✔ opiniones: límite diario que no se reinicia al borrar ni falseando la fecha
✔ opiniones: una por persona, sin enlaces y con nota válida
✔ opiniones: con 3 reportes se oculta y no se puede republicar borrándola
✔ opiniones públicas: sin correo ni identificador del autor
✔ límites de cuenta gratuita, también reactivando alertas
✔ push: solo servicios de navegadores (SSRF) y traspaso con las claves
✔ consumo real con repostajes parciales y gasto mensual en hora española
✔ importación: duplicados, precios que cambian, historial y datos antiguos
✔ así fallaba antes: con lotes sueltos, un corte deja precios mezclados
✔ importación de todo o nada: un fallo en cualquier punto deja intacta la anterior
✔ importación: una lista mucho más corta o sin precios se rechaza; a los dos días se acepta
✔ gasolinera que desaparece: su precio se quita al momento, la ficha al día siguiente, y el historial queda
✔ importación del tamaño real: 11.500 gasolineras en 6 lotes
✔ alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube
✔ una gasolinera solo para socios no impide que la alerta de una zona se rearme
✔ RGPD: exportar solo lo propio y borrar la cuenta sin dejar rastro
✔ la migración de refuerzo se puede repetir y el reinicio deja todo limpio
✔ quitar un vehículo conserva sus repostajes; borrar la cuenta sigue borrándolo todo
✔ la función del servidor funciona aunque el proyecto no abra nada a service_role por defecto
  ✔ petición de más de 30 s (con los tiempos reales): nada empieza hasta que la anterior ha terminado
  ✔ dos guardados seguidos, y guardar y quitar a la vez
  ✔ alta de alerta que se corta y llega tarde: ni se duplica ni vuelve si se ha quitado
  ✔ dos cambios de nombre con el primero retrasado: gana el último
  ✔ cambio de cuenta con una sincronización en marcha: nada pasa de una a otra y lo pendiente espera a su dueña
  ✔ salir con una subida en marcha: termina, no se pierde nada y el dispositivo queda limpio
  ✔ borrar la cuenta con una subida en marcha: no queda nada aquí ni allí
  ✔ borrar la cuenta y perder la respuesta: se comprueba si de verdad se ha borrado
  ✔ fallos seguidos y vuelta: se reintenta sin duplicar
  ✔ dos pestañas sincronizando a la vez no escriben a la vez ni duplican
  ✔ quitar algo antes de que cargue la librería de cuentas (o sin conexión): no reaparece
  ✔ salir sin poder cargar la librería avisa de lo que se perdería
  ✔ editar el vehículo mientras se sincroniza, o si el servidor lo rechaza, no pierde el cambio
  ✔ salir no deja preferencias ni datos para la siguiente cuenta
  ✔ ninguna escritura lleva la identidad de otra cuenta
✔ cola de sincronización
  ✔ registro: valida, exige aceptar la privacidad, pide confirmar el correo y rechaza repetidos
  ✔ entrar, seguir dentro al recargar, y salir
  ✔ recuperar la contraseña: pide el enlace, lo abre, cambia la clave y la vieja deja de valer
  ✔ un enlace caducado se explica
  ✔ salir con datos que no se han podido subir avisa antes de borrarlos
✔ cuentas
✔ todos los enlaces y archivos locales existen
✔ identificadores únicos, etiquetas con su campo e ids que usa el código
✔ SEO: título, descripción, canónica, sitemap y páginas privadas fuera del índice
✔ el menú, la portada y el README cuentan los mismos 10 apartados
✔ contraste de los textos (WCAG AA, 4,5:1) en claro y oscuro
✔ el service worker guarda archivos que existen y no toca los precios
✔ la guía de Supabase coincide con los archivos: todas las migraciones, en orden, y todos los secretos
✔ sin el secreto correcto no hace nada
✔ comprobar el secreto (lo usa programar_importacion.sql) no importa nada
✔ si no se llega al Ministerio, el error dice el fallo de cada dirección y si la función está fuera de la UE
✔ importa precios, descarta coordenadas imposibles y admite repetidas
✔ respuestas malas (caída, incompleta, sin fecha, antigua) no tocan los precios y quedan registradas
✔ se recupera en la siguiente ejecución y guarda el historial
✔ fallo a mitad (cualquier lote, la publicación, base caída): siguen los precios anteriores y la siguiente se recupera
✔ fechas del Ministerio imposibles o futuras no se importan
✔ una respuesta con fichas raras no tira la importación, y una fecha del año 26 no pasa por buena
✔ se publica pero la respuesta se pierde: se da por buena y sin error en el registro
✔ la publicación no llega a hacerse y antes hubo otra con la misma fecha: no se da por buena la de antes
✔ tres ejecuciones a la vez: acaban bien y los precios son de una sola lista
✔ el guion de Supabase pasa contra el simulador, lo dice, y no deja nada ni escribe la dirección o las claves
✔ se niega a tocar un proyecto con cuentas de otros o el de la web, y falla si no puede limpiar
✔ sin credenciales, o si falta alguna, no se da por aprobado: sale como omitido
✔ falta un lote, sea cual sea
✔ números fuera de rango: no se admiten al cargar ni, si estuvieran, al publicar
✔ lote repetido: el mismo no hace nada; con otro contenido se rechaza y se queda el primero
✔ lotes vacíos, que no son una lista o de una importación que no existe
✔ las estaciones y los precios no son los anunciados
✔ anuncios sin sentido: sin precios, sin lotes, más lotes que estaciones
✔ combustibles que no están en el catálogo: se rechaza todo y se dice cuál
✔ precios nulos, que no son números o fuera de rango: se rechaza todo y se dice cuál
✔ fichas sin identificador, sin coordenadas o sin lista de precios: se rechaza todo
✔ un combustible repetido dentro de la misma ficha no cuadra con lo anunciado
✔ un fallo ya empezada la escritura (en cualquiera de sus pasos) deja los precios, el historial y las fichas como estaban
✔ llega exactamente lo anunciado: se publica, y cada precio es el recibido
✔ fechas: vacía, futura, de hace más de un día o anterior a lo publicado
✔ descartar no toca lo publicado, y una importación abandonada no estorba a la siguiente
✔ los lotes pueden llegar desordenados; al publicar todo cambia a la vez y no quedan restos
✔ misma fecha con un precio menos: no se queda el de antes
✔ informe: solo es aprobado lo que ha terminado, sin fallos y sin omitidas
✔ resumen de GitHub: aprobada, fallida, omitida, cancelada y sin ejecutar son cinco cosas distintas, y solo la primera sale bien
✔ npm audit: el informe dice la cifra que da, y sin cifra es un fallo
✔ informe: la salida completa de cada orden vale, y con cualquier cambio en la orden deja de valer
✔ informe: una ejecución parcial, a medias, repetida, de otro código o con otro entorno no cuenta
✔ informe: filtrar pruebas de verdad, con argumentos o con el entorno, no da nunca una ejecución completa
✔ informe: con el npm de verdad, la orden exacta vale; con argumentos o con el entorno filtrado, no
✔ informe: "ejecutar" solo admite una clave conocida, sin argumentos, y limpia el entorno
✔ huella: cambia con cualquier archivo menos con el propio informe
✔ el resumen entiende la salida de verdad de node --test
✔ flujos: los servicios de otros no se lanzan en los PR, y ningún fallo se esconde
✔ RESULTADOS.md: separa local, GitHub y servicios externos, y dice de cada una el commit y el entorno
✔ RESULTADOS.md: cualquier cifra cambiada a mano, fila borrada o commit de otro código se detecta
✔ informe: un resultado de GitHub solo es aprobado si el trabajo acaba bien, sus cifras lo dicen y es de este código
✔ avisos: distingue entre Google, la red y el navegador
✔ avisos: un envío rechazado por culpa de LitroGo es un fallo, no una prueba omitida
✔ service worker: una bajada nueva vuelve a sonar; el mismo aviso repetido, no; y solo se abren páginas de LitroGo
✔ con valores mal puestos no se toca nada: ni las extensiones, ni la función
✔ si el secreto no es el de la función, o la función no responde bien, no se programa y se dice por qué
✔ con una programación que funciona, ningún fallo la cambia, la duplica ni la pierde
✔ ejecutado a trozos no programa nada
✔ el secreto no sale en ningún mensaje, aunque se ponga en el sitio de la dirección o lo repita quien falla
✔ primera instalación y segunda ejecución: cambia los datos, no duplica, quita las repetidas y reactiva
  ✔ si el navegador la cancela, al abrir la web se vuelve a registrar sola
  ✔ si el navegador la cambia por otra, o es de otra clave, no se espera al día siguiente
  ✔ nunca vuelve sola si la persona no los había activado, los ha desactivado, ha salido o es otra
  ✔ desactivarlos mientras se están renovando gana siempre
✔ avisos: renovar la suscripción
  ✔ si las rutas llegan antes de abrirse, sigue en pantalla
  ✔ si las rutas llegan ya abierto, sigue en pantalla
✔ mapa: el globo de la gasolinera elegida
  ✔ todos valen null: se abren todas las páginas sin errores
  ✔ todos valen "x": se abren todas las páginas sin errores
  ✔ todos valen 7: se abren todas las páginas sin errores
  ✔ todos valen []: se abren todas las páginas sin errores
  ✔ todos valen {}: se abren todas las páginas sin errores
  ✔ todos valen [null]: se abren todas las páginas sin errores
  ✔ todos valen [{}]: se abren todas las páginas sin errores
  ✔ todos valen {"a":null}: se abren todas las páginas sin errores
  ✔ un elemento dañado en una lista no se lleva por delante a los buenos, y el mapa se abre igual
✔ datos guardados en el navegador, dañados
  ✔ buscador: la dirección escrita mientras tanto no se pierde, y el botón vuelve a funcionar
  ✔ comparador: lo mismo
  ✔ radar parado enseguida: la pantalla no se queda encendida
✔ ubicación que llega tarde
  ✔ quitar un coche conserva sus repostajes en la cuenta y en los dos dispositivos
  ✔ reportar una opinión desde la página, con uno de los motivos que admite la base
  ✔ una opinión oculta por moderación no se anuncia como pública al volver a escribirla
  ✔ lo que el formulario de repostajes acepta, la cuenta también
  ✔ guardar varias cosas seguidas no las sube dos veces ni da avisos falsos
  ✔ borrar un repostaje mientras se está subiendo no lo resucita
  ✔ salir no deja en el dispositivo ninguna gasolinera ni marca de la cuenta
  ✔ «Borrar mis datos» cierra la sesión de verdad aunque quede algo sin subir
  ✔ una respuesta más vieja que la guardada no la sustituye
  ✔ el historial propio no apunta como de hoy un precio de otro día
✔ revisión
✔ sin código en línea y con política de contenido en todas las páginas
✔ no hay secretos en los archivos ni en el historial de git
✔ privacidad: sigue marcada como borrador mientras falten datos, y nombra todos los servicios externos
✔ la función del servidor y la web usan versiones fijas
✔ js/config.js solo lleva claves públicas
✔ las librerías externas llevan la firma del archivo exacto que se ha probado
✔ los flujos de GitHub: solo lectura, acciones fijadas y sin secretos en los de los PR
  ✔ lo guardado sin cuenta sube al registrarse y aparece en el otro dispositivo
  ✔ repetir la sincronización no duplica nada
  ✔ quitar en un dispositivo lo quita en el otro, sin resucitar
  ✔ con el servidor caído no se pierde nada y se sube al volver
  ✔ pasado el límite gratuito avisa y conserva lo local
  ✔ otra cuenta no ve nada de Ana
  ✔ opinión: Ana publica, Beto la ve y la reporta, Ana la borra
  ✔ salir limpia el dispositivo
  ✔ borrar la cuenta exige la contraseña y no deja rastro
✔ cuenta, sincronización entre dispositivos, sin conexión, aislamiento, opiniones y borrado
✔ una ejecución de más de diez minutos conserva el turno porque lo renueva; las demás, cada minuto, no pueden entrar
✔ dos ejecuciones durante más de diez minutos: la primera se queda congelada, pierde el turno y al despertar se para
✔ así fallaba antes: el turno de diez minutos se acababa y las dos mandaban los mismos
✔ si el proceso se detiene con el turno casi acabado, no empieza envíos nuevos y lo no enviado queda pendiente
✔ interrumpida a mitad del envío: no se repite lo que pudo salir y la siguiente manda el resto
✔ Google no contesta a tiempo: no se repite; un rechazo seguro deja la alerta como estaba y se reintenta
✔ se cambia, pausa o borra la alerta mientras espera su turno: ya no sale
✔ un error o una excepción en cualquier paso suelta el turno
✔ solo el dueño renueva, reserva, cierra o suelta; un turno caducado está perdido aunque nadie lo haya cogido
✔ se acaba el tiempo de la función: para entre lotes y deja el resto para la próxima
✔ el envío de verdad: contesta, rechaza, caduca, se cuelga, gotea, corta y no hay nadie
✔ el texto del aviso lleva la unidad del Ministerio: €/kg para gas natural e hidrógeno, €/L para lo demás
✔ hora del Ministerio: invierno, verano y textos raros
✔ antigüedad de los datos
✔ listado: respuestas incompletas, duplicados y coordenadas imposibles
✔ provincias que toca una búsqueda
✔ coste real: una más barata pero lejos puede salir más cara
✔ calculadora de ahorro
✔ horarios publicados
✔ tendencia: solo con datos suficientes y sin inventar
✔ alertas: avisan una vez, repiten si baja más o a la semana
✔ marcas, oportunidad y mediana
✔ repostajes: consumo real con parciales y ahorro solo donde hay media
✔ día local, no UTC
✔ fechas imposibles y cambios de hora
✔ fecha futura: no se acepta
✔ horario con la hora de la gasolinera: Canarias va una hora por detrás
✔ la función del servidor entiende las fechas igual que la web
✔ un identificador que no sea un número se descarta: va dentro del HTML
  ✔ móvil 360: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ tableta 820: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ ordenador 1440: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ buscador: orden por precio, cercanía y coste real; filtros; mapa con precios; sin XSS
  ✔ buscador: solo descarga las provincias necesarias, una vez cada una
  ✔ buscador: dirección inexistente, sugerencias con teclado y fuera de España
  ✔ caída del Ministerio: lo dice, se recupera y nunca da por actuales precios viejos
  ✔ respuesta incompleta del Ministerio: no se usa
  ✔ sin rutas ni mapa vectorial: línea recta y la lista funciona
  ✔ ubicación permitida, bloqueada y rechazada
  ✔ radar: sigue el movimiento y se para
  ✔ comparador: 4 como máximo, coste con y sin viaje, y vaciar
  ✔ calculadora: elige la de menor coste real y las cuentas cuadran
  ✔ historial: evolución, tendencia con fuente, y marcas de España solo al pedirlas
  ✔ favoritos: precio de ahora, cerradas y Ministerio caído
  ✔ alertas: objetivo, cualquier bajada, aviso único y borrar
  ✔ repostajes: validación, media oficial, consumo, CSV y borrar
  ✔ cuenta: vehículos, preferencias, descarga, borrado y servidor caído bien explicado
  ✔ opiniones: ficha con horario; con el servidor caído no se finge que se publica
  ✔ inicio: oportunidad con cifras y fecha; formulario; menú con teclado; enlaces antiguos
  ✔ sin conexión: la web abre con el service worker y conserva la fecha de los precios
  ✔ rendimiento: resultados en menos de 3 s y poco peso propio
  ✔ una provincia vecina caída: se ven las demás y se avisa de que falta
  ✔ el Ministerio se queda colgado: a los 8 s se enseña lo guardado, con aviso
  ✔ el Ministerio contesta con precios viejos, sin fecha válida o del futuro
  ✔ las de venta restringida se marcan y no cuentan como la más barata
  ✔ sin acceso externo inesperado: solo los servicios declarados
  ✔ dirección que no existe en /LitroGo/: la página 404 sale con su aspecto y sus enlaces
  ✔ calculadora sin rutas: el desvío usa la distancia estimada por carretera, no la línea recta
  ✔ después de publicar una versión nueva, la siguiente visita ya la usa entera
  ✔ sin conexión: se abre también una página que nunca se había visitado
  ✔ un doble clic no crea dos alertas iguales, y otra distinta sí se puede
  ✔ el campo de dirección marca el foco
✔ web
ℹ pass 230
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local tipos

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:tipos
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:15:29.695Z
SALIDA 0
```

### Local enl

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:enlaces
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:15:40.460Z
✔ todos los enlaces y archivos locales existen
✔ identificadores únicos, etiquetas con su campo e ids que usa el código
✔ SEO: título, descripción, canónica, sitemap y páginas privadas fuera del índice
✔ el menú, la portada y el README cuentan los mismos 10 apartados
✔ contraste de los textos (WCAG AA, 4,5:1) en claro y oscuro
✔ el service worker guarda archivos que existen y no toca los precios
✔ la guía de Supabase coincide con los archivos: todas las migraciones, en orden, y todos los secretos
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local seg

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:seguridad
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:15:50.223Z
✔ sin código en línea y con política de contenido en todas las páginas
✔ no hay secretos en los archivos ni en el historial de git
✔ privacidad: sigue marcada como borrador mientras falten datos, y nombra todos los servicios externos
✔ la función del servidor y la web usan versiones fijas
✔ js/config.js solo lleva claves públicas
✔ las librerías externas llevan la firma del archivo exacto que se ha probado
✔ los flujos de GitHub: solo lectura, acciones fijadas y sin secretos en los de los PR
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local pg15

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:postgres
ENTORNO PG_PRUEBAS=(puesta)
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:15:29.721Z
✔ fechas: el año también tiene que ser el recibido (0026 no es 1926 ni 2026)
✔ fechas: la web y el servidor dicen siempre lo mismo, también en todos los cambios de hora de 2000 a 2099
✔ precios: decimales exactos y nada de aprovechar un número a medias; igual en la web y en el servidor
✔ una estación repetida: la web se queda con la primera, como el servidor
Base de datos: PostgreSQL 15.20
✔ corrección de un precio con la misma fecha: el historial se queda con el bueno
✔ el hidrógeno (de 10 a 25 € el kilo) también se importa; un litro a 19,99 € sigue sin valer
✔ una importación abandonada queda apuntada en el registro y se limpia sola
✔ alertas: marcarlas como cumplidas no permite guardar infinitas
✔ alertas: el alta lleva su identificador, y repetirla no la duplica ni deja usar la de otro
✔ turno de avisos: uno a la vez, caduca solo y no lo suelta quien no lo tiene
✔ vehículos: la fecha del último cambio la pone el servidor
✔ la migración de la auditoría se puede repetir sin perder datos
✔ permisos EXECUTE de todas las funciones de public
✔ todas las tablas tienen RLS y anon no puede escribir en ninguna
✔ las funciones del servidor rechazan a visitantes y usuarios
✔ lo que se cree en el futuro nace cerrado
✔ un usuario no ve, modifica ni borra datos de otro
✔ nadie se hace premium ni cambia precios desde el navegador
✔ inyección SQL: los parámetros se tratan como datos
✔ opiniones: límite diario que no se reinicia al borrar ni falseando la fecha
✔ opiniones: una por persona, sin enlaces y con nota válida
✔ opiniones: con 3 reportes se oculta y no se puede republicar borrándola
✔ opiniones públicas: sin correo ni identificador del autor
✔ límites de cuenta gratuita, también reactivando alertas
✔ push: solo servicios de navegadores (SSRF) y traspaso con las claves
✔ consumo real con repostajes parciales y gasto mensual en hora española
✔ importación: duplicados, precios que cambian, historial y datos antiguos
✔ así fallaba antes: con lotes sueltos, un corte deja precios mezclados
✔ importación de todo o nada: un fallo en cualquier punto deja intacta la anterior
✔ importación: una lista mucho más corta o sin precios se rechaza; a los dos días se acepta
✔ gasolinera que desaparece: su precio se quita al momento, la ficha al día siguiente, y el historial queda
✔ importación del tamaño real: 11.500 gasolineras en 6 lotes
✔ alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube
✔ una gasolinera solo para socios no impide que la alerta de una zona se rearme
✔ RGPD: exportar solo lo propio y borrar la cuenta sin dejar rastro
✔ la migración de refuerzo se puede repetir y el reinicio deja todo limpio
✔ quitar un vehículo conserva sus repostajes; borrar la cuenta sigue borrándolo todo
✔ la función del servidor funciona aunque el proyecto no abra nada a service_role por defecto
✔ falta un lote, sea cual sea
✔ números fuera de rango: no se admiten al cargar ni, si estuvieran, al publicar
✔ lote repetido: el mismo no hace nada; con otro contenido se rechaza y se queda el primero
✔ lotes vacíos, que no son una lista o de una importación que no existe
✔ las estaciones y los precios no son los anunciados
✔ anuncios sin sentido: sin precios, sin lotes, más lotes que estaciones
✔ combustibles que no están en el catálogo: se rechaza todo y se dice cuál
✔ precios nulos, que no son números o fuera de rango: se rechaza todo y se dice cuál
✔ fichas sin identificador, sin coordenadas o sin lista de precios: se rechaza todo
✔ un combustible repetido dentro de la misma ficha no cuadra con lo anunciado
✔ un fallo ya empezada la escritura (en cualquiera de sus pasos) deja los precios, el historial y las fichas como estaban
✔ llega exactamente lo anunciado: se publica, y cada precio es el recibido
✔ fechas: vacía, futura, de hace más de un día o anterior a lo publicado
✔ descartar no toca lo publicado, y una importación abandonada no estorba a la siguiente
✔ los lotes pueden llegar desordenados; al publicar todo cambia a la vez y no quedan restos
✔ misma fecha con un precio menos: no se queda el de antes
✔ dos a la vez, primero la nueva: la vieja espera y se rechaza
✔ dos a la vez, primero la vieja: gana la nueva
✔ la misma importación publicada dos veces a la vez: una sola vale
✔ la conexión se corta a mitad de publicar: precios intactos y se puede repetir
✔ no se publica con un lote a medio llegar
✔ doce importaciones en carrera y desordenadas: queda la más reciente, entera
✔ límites de cuenta con peticiones simultáneas
✔ tope de repostajes con peticiones simultáneas (antes se podía saltar)
✔ tres reportes simultáneos ocultan la opinión (antes podía seguir publicada)
✔ el turno de avisos lo coge una sola de muchas ejecuciones simultáneas
✔ dos ejecuciones reservan a la vez: solo la dueña del turno, y ningún aviso se reserva dos veces
✔ un turno que caduca mientras la consulta espera un bloqueo se da por perdido
✔ una ejecución de más de diez minutos conserva el turno porque lo renueva; las demás, cada minuto, no pueden entrar
✔ dos ejecuciones durante más de diez minutos: la primera se queda congelada, pierde el turno y al despertar se para
✔ así fallaba antes: el turno de diez minutos se acababa y las dos mandaban los mismos
✔ si el proceso se detiene con el turno casi acabado, no empieza envíos nuevos y lo no enviado queda pendiente
✔ interrumpida a mitad del envío: no se repite lo que pudo salir y la siguiente manda el resto
✔ Google no contesta a tiempo: no se repite; un rechazo seguro deja la alerta como estaba y se reintenta
✔ se cambia, pausa o borra la alerta mientras espera su turno: ya no sale
✔ un error o una excepción en cualquier paso suelta el turno
✔ solo el dueño renueva, reserva, cierra o suelta; un turno caducado está perdido aunque nadie lo haya cogido
✔ se acaba el tiempo de la función: para entre lotes y deja el resto para la próxima
✔ el envío de verdad: contesta, rechaza, caduca, se cuelga, gotea, corta y no hay nadie
✔ el texto del aviso lleva la unidad del Ministerio: €/kg para gas natural e hidrógeno, €/L para lo demás
ℹ pass 78
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local pg17

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:postgres
ENTORNO PG_PRUEBAS=(puesta)
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:18:08.482Z
✔ fechas: el año también tiene que ser el recibido (0026 no es 1926 ni 2026)
✔ fechas: la web y el servidor dicen siempre lo mismo, también en todos los cambios de hora de 2000 a 2099
✔ precios: decimales exactos y nada de aprovechar un número a medias; igual en la web y en el servidor
✔ una estación repetida: la web se queda con la primera, como el servidor
Base de datos: PostgreSQL 17.12
✔ corrección de un precio con la misma fecha: el historial se queda con el bueno
✔ el hidrógeno (de 10 a 25 € el kilo) también se importa; un litro a 19,99 € sigue sin valer
✔ una importación abandonada queda apuntada en el registro y se limpia sola
✔ alertas: marcarlas como cumplidas no permite guardar infinitas
✔ alertas: el alta lleva su identificador, y repetirla no la duplica ni deja usar la de otro
✔ turno de avisos: uno a la vez, caduca solo y no lo suelta quien no lo tiene
✔ vehículos: la fecha del último cambio la pone el servidor
✔ la migración de la auditoría se puede repetir sin perder datos
✔ permisos EXECUTE de todas las funciones de public
✔ todas las tablas tienen RLS y anon no puede escribir en ninguna
✔ las funciones del servidor rechazan a visitantes y usuarios
✔ lo que se cree en el futuro nace cerrado
✔ un usuario no ve, modifica ni borra datos de otro
✔ nadie se hace premium ni cambia precios desde el navegador
✔ inyección SQL: los parámetros se tratan como datos
✔ opiniones: límite diario que no se reinicia al borrar ni falseando la fecha
✔ opiniones: una por persona, sin enlaces y con nota válida
✔ opiniones: con 3 reportes se oculta y no se puede republicar borrándola
✔ opiniones públicas: sin correo ni identificador del autor
✔ límites de cuenta gratuita, también reactivando alertas
✔ push: solo servicios de navegadores (SSRF) y traspaso con las claves
✔ consumo real con repostajes parciales y gasto mensual en hora española
✔ importación: duplicados, precios que cambian, historial y datos antiguos
✔ así fallaba antes: con lotes sueltos, un corte deja precios mezclados
✔ importación de todo o nada: un fallo en cualquier punto deja intacta la anterior
✔ importación: una lista mucho más corta o sin precios se rechaza; a los dos días se acepta
✔ gasolinera que desaparece: su precio se quita al momento, la ficha al día siguiente, y el historial queda
✔ importación del tamaño real: 11.500 gasolineras en 6 lotes
✔ alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube
✔ una gasolinera solo para socios no impide que la alerta de una zona se rearme
✔ RGPD: exportar solo lo propio y borrar la cuenta sin dejar rastro
✔ la migración de refuerzo se puede repetir y el reinicio deja todo limpio
✔ quitar un vehículo conserva sus repostajes; borrar la cuenta sigue borrándolo todo
✔ la función del servidor funciona aunque el proyecto no abra nada a service_role por defecto
✔ falta un lote, sea cual sea
✔ números fuera de rango: no se admiten al cargar ni, si estuvieran, al publicar
✔ lote repetido: el mismo no hace nada; con otro contenido se rechaza y se queda el primero
✔ lotes vacíos, que no son una lista o de una importación que no existe
✔ las estaciones y los precios no son los anunciados
✔ anuncios sin sentido: sin precios, sin lotes, más lotes que estaciones
✔ combustibles que no están en el catálogo: se rechaza todo y se dice cuál
✔ precios nulos, que no son números o fuera de rango: se rechaza todo y se dice cuál
✔ fichas sin identificador, sin coordenadas o sin lista de precios: se rechaza todo
✔ un combustible repetido dentro de la misma ficha no cuadra con lo anunciado
✔ un fallo ya empezada la escritura (en cualquiera de sus pasos) deja los precios, el historial y las fichas como estaban
✔ llega exactamente lo anunciado: se publica, y cada precio es el recibido
✔ fechas: vacía, futura, de hace más de un día o anterior a lo publicado
✔ descartar no toca lo publicado, y una importación abandonada no estorba a la siguiente
✔ los lotes pueden llegar desordenados; al publicar todo cambia a la vez y no quedan restos
✔ misma fecha con un precio menos: no se queda el de antes
✔ dos a la vez, primero la nueva: la vieja espera y se rechaza
✔ dos a la vez, primero la vieja: gana la nueva
✔ la misma importación publicada dos veces a la vez: una sola vale
✔ la conexión se corta a mitad de publicar: precios intactos y se puede repetir
✔ no se publica con un lote a medio llegar
✔ doce importaciones en carrera y desordenadas: queda la más reciente, entera
✔ límites de cuenta con peticiones simultáneas
✔ tope de repostajes con peticiones simultáneas (antes se podía saltar)
✔ tres reportes simultáneos ocultan la opinión (antes podía seguir publicada)
✔ el turno de avisos lo coge una sola de muchas ejecuciones simultáneas
✔ dos ejecuciones reservan a la vez: solo la dueña del turno, y ningún aviso se reserva dos veces
✔ un turno que caduca mientras la consulta espera un bloqueo se da por perdido
✔ una ejecución de más de diez minutos conserva el turno porque lo renueva; las demás, cada minuto, no pueden entrar
✔ dos ejecuciones durante más de diez minutos: la primera se queda congelada, pierde el turno y al despertar se para
✔ así fallaba antes: el turno de diez minutos se acababa y las dos mandaban los mismos
✔ si el proceso se detiene con el turno casi acabado, no empieza envíos nuevos y lo no enviado queda pendiente
✔ interrumpida a mitad del envío: no se repite lo que pudo salir y la siguiente manda el resto
✔ Google no contesta a tiempo: no se repite; un rechazo seguro deja la alerta como estaba y se reintenta
✔ se cambia, pausa o borra la alerta mientras espera su turno: ya no sale
✔ un error o una excepción en cualquier paso suelta el turno
✔ solo el dueño renueva, reserva, cierra o suelta; un turno caducado está perdido aunque nadie lo haya cogido
✔ se acaba el tiempo de la función: para entre lotes y deja el resto para la próxima
✔ el envío de verdad: contesta, rechaza, caduca, se cuelga, gotea, corta y no hay nadie
✔ el texto del aviso lleva la unidad del Ministerio: €/kg para gas natural e hidrógeno, €/L para lo demás
ℹ pass 78
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local pg18

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:postgres
ENTORNO PG_PRUEBAS=(puesta)
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:18:46.954Z
✔ fechas: el año también tiene que ser el recibido (0026 no es 1926 ni 2026)
✔ fechas: la web y el servidor dicen siempre lo mismo, también en todos los cambios de hora de 2000 a 2099
✔ precios: decimales exactos y nada de aprovechar un número a medias; igual en la web y en el servidor
✔ una estación repetida: la web se queda con la primera, como el servidor
Base de datos: PostgreSQL 18.7
✔ corrección de un precio con la misma fecha: el historial se queda con el bueno
✔ el hidrógeno (de 10 a 25 € el kilo) también se importa; un litro a 19,99 € sigue sin valer
✔ una importación abandonada queda apuntada en el registro y se limpia sola
✔ alertas: marcarlas como cumplidas no permite guardar infinitas
✔ alertas: el alta lleva su identificador, y repetirla no la duplica ni deja usar la de otro
✔ turno de avisos: uno a la vez, caduca solo y no lo suelta quien no lo tiene
✔ vehículos: la fecha del último cambio la pone el servidor
✔ la migración de la auditoría se puede repetir sin perder datos
✔ permisos EXECUTE de todas las funciones de public
✔ todas las tablas tienen RLS y anon no puede escribir en ninguna
✔ las funciones del servidor rechazan a visitantes y usuarios
✔ lo que se cree en el futuro nace cerrado
✔ un usuario no ve, modifica ni borra datos de otro
✔ nadie se hace premium ni cambia precios desde el navegador
✔ inyección SQL: los parámetros se tratan como datos
✔ opiniones: límite diario que no se reinicia al borrar ni falseando la fecha
✔ opiniones: una por persona, sin enlaces y con nota válida
✔ opiniones: con 3 reportes se oculta y no se puede republicar borrándola
✔ opiniones públicas: sin correo ni identificador del autor
✔ límites de cuenta gratuita, también reactivando alertas
✔ push: solo servicios de navegadores (SSRF) y traspaso con las claves
✔ consumo real con repostajes parciales y gasto mensual en hora española
✔ importación: duplicados, precios que cambian, historial y datos antiguos
✔ así fallaba antes: con lotes sueltos, un corte deja precios mezclados
✔ importación de todo o nada: un fallo en cualquier punto deja intacta la anterior
✔ importación: una lista mucho más corta o sin precios se rechaza; a los dos días se acepta
✔ gasolinera que desaparece: su precio se quita al momento, la ficha al día siguiente, y el historial queda
✔ importación del tamaño real: 11.500 gasolineras en 6 lotes
✔ alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube
✔ una gasolinera solo para socios no impide que la alerta de una zona se rearme
✔ RGPD: exportar solo lo propio y borrar la cuenta sin dejar rastro
✔ la migración de refuerzo se puede repetir y el reinicio deja todo limpio
✔ quitar un vehículo conserva sus repostajes; borrar la cuenta sigue borrándolo todo
✔ la función del servidor funciona aunque el proyecto no abra nada a service_role por defecto
✔ falta un lote, sea cual sea
✔ números fuera de rango: no se admiten al cargar ni, si estuvieran, al publicar
✔ lote repetido: el mismo no hace nada; con otro contenido se rechaza y se queda el primero
✔ lotes vacíos, que no son una lista o de una importación que no existe
✔ las estaciones y los precios no son los anunciados
✔ anuncios sin sentido: sin precios, sin lotes, más lotes que estaciones
✔ combustibles que no están en el catálogo: se rechaza todo y se dice cuál
✔ precios nulos, que no son números o fuera de rango: se rechaza todo y se dice cuál
✔ fichas sin identificador, sin coordenadas o sin lista de precios: se rechaza todo
✔ un combustible repetido dentro de la misma ficha no cuadra con lo anunciado
✔ un fallo ya empezada la escritura (en cualquiera de sus pasos) deja los precios, el historial y las fichas como estaban
✔ llega exactamente lo anunciado: se publica, y cada precio es el recibido
✔ fechas: vacía, futura, de hace más de un día o anterior a lo publicado
✔ descartar no toca lo publicado, y una importación abandonada no estorba a la siguiente
✔ los lotes pueden llegar desordenados; al publicar todo cambia a la vez y no quedan restos
✔ misma fecha con un precio menos: no se queda el de antes
✔ dos a la vez, primero la nueva: la vieja espera y se rechaza
✔ dos a la vez, primero la vieja: gana la nueva
✔ la misma importación publicada dos veces a la vez: una sola vale
✔ la conexión se corta a mitad de publicar: precios intactos y se puede repetir
✔ no se publica con un lote a medio llegar
✔ doce importaciones en carrera y desordenadas: queda la más reciente, entera
✔ límites de cuenta con peticiones simultáneas
✔ tope de repostajes con peticiones simultáneas (antes se podía saltar)
✔ tres reportes simultáneos ocultan la opinión (antes podía seguir publicada)
✔ el turno de avisos lo coge una sola de muchas ejecuciones simultáneas
✔ dos ejecuciones reservan a la vez: solo la dueña del turno, y ningún aviso se reserva dos veces
✔ un turno que caduca mientras la consulta espera un bloqueo se da por perdido
✔ una ejecución de más de diez minutos conserva el turno porque lo renueva; las demás, cada minuto, no pueden entrar
✔ dos ejecuciones durante más de diez minutos: la primera se queda congelada, pierde el turno y al despertar se para
✔ así fallaba antes: el turno de diez minutos se acababa y las dos mandaban los mismos
✔ si el proceso se detiene con el turno casi acabado, no empieza envíos nuevos y lo no enviado queda pendiente
✔ interrumpida a mitad del envío: no se repite lo que pudo salir y la siguiente manda el resto
✔ Google no contesta a tiempo: no se repite; un rechazo seguro deja la alerta como estaba y se reintenta
✔ se cambia, pausa o borra la alerta mientras espera su turno: ya no sale
✔ un error o una excepción en cualquier paso suelta el turno
✔ solo el dueño renueva, reserva, cierra o suelta; un turno caducado está perdido aunque nadie lo haya cogido
✔ se acaba el tiempo de la función: para entre lotes y deja el resto para la próxima
✔ el envío de verdad: contesta, rechaza, caduca, se cuelga, gotea, corta y no hay nadie
✔ el texto del aviso lleva la unidad del Ministerio: €/kg para gas natural e hidrógeno, €/L para lo demás
ℹ pass 78
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local audit

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm audit
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:18:13.213Z
found 0 vulnerabilities
SALIDA 0
```

### Local oct

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:web
ENTORNO RELOJ=2026-10-25T00:30:00Z
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:19:23.817Z
  ✔ lo guardado sin cuenta sube al registrarse y aparece en el otro dispositivo
  ✔ repetir la sincronización no duplica nada
  ✔ quitar en un dispositivo lo quita en el otro, sin resucitar
  ✔ con el servidor caído no se pierde nada y se sube al volver
  ✔ pasado el límite gratuito avisa y conserva lo local
  ✔ otra cuenta no ve nada de Ana
  ✔ opinión: Ana publica, Beto la ve y la reporta, Ana la borra
  ✔ salir limpia el dispositivo
  ✔ borrar la cuenta exige la contraseña y no deja rastro
✔ cuenta, sincronización entre dispositivos, sin conexión, aislamiento, opiniones y borrado
  ✔ móvil 360: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ tableta 820: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ ordenador 1440: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ buscador: orden por precio, cercanía y coste real; filtros; mapa con precios; sin XSS
  ✔ buscador: solo descarga las provincias necesarias, una vez cada una
  ✔ buscador: dirección inexistente, sugerencias con teclado y fuera de España
  ✔ caída del Ministerio: lo dice, se recupera y nunca da por actuales precios viejos
  ✔ respuesta incompleta del Ministerio: no se usa
  ✔ sin rutas ni mapa vectorial: línea recta y la lista funciona
  ✔ ubicación permitida, bloqueada y rechazada
  ✔ radar: sigue el movimiento y se para
  ✔ comparador: 4 como máximo, coste con y sin viaje, y vaciar
  ✔ calculadora: elige la de menor coste real y las cuentas cuadran
  ✔ historial: evolución, tendencia con fuente, y marcas de España solo al pedirlas
  ✔ favoritos: precio de ahora, cerradas y Ministerio caído
  ✔ alertas: objetivo, cualquier bajada, aviso único y borrar
  ✔ repostajes: validación, media oficial, consumo, CSV y borrar
  ✔ cuenta: vehículos, preferencias, descarga, borrado y servidor caído bien explicado
  ✔ opiniones: ficha con horario; con el servidor caído no se finge que se publica
  ✔ inicio: oportunidad con cifras y fecha; formulario; menú con teclado; enlaces antiguos
  ✔ sin conexión: la web abre con el service worker y conserva la fecha de los precios
  ✔ rendimiento: resultados en menos de 3 s y poco peso propio
  ✔ una provincia vecina caída: se ven las demás y se avisa de que falta
  ✔ el Ministerio se queda colgado: a los 8 s se enseña lo guardado, con aviso
  ✔ el Ministerio contesta con precios viejos, sin fecha válida o del futuro
  ✔ las de venta restringida se marcan y no cuentan como la más barata
  ✔ sin acceso externo inesperado: solo los servicios declarados
  ✔ dirección que no existe en /LitroGo/: la página 404 sale con su aspecto y sus enlaces
  ✔ calculadora sin rutas: el desvío usa la distancia estimada por carretera, no la línea recta
  ✔ después de publicar una versión nueva, la siguiente visita ya la usa entera
  ✔ sin conexión: se abre también una página que nunca se había visitado
  ✔ un doble clic no crea dos alertas iguales, y otra distinta sí se puede
  ✔ el campo de dirección marca el foco
✔ web
ℹ pass 43
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local mar

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:web
ENTORNO RELOJ=2026-03-29T01:00:30Z
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:20:09.599Z
  ✔ lo guardado sin cuenta sube al registrarse y aparece en el otro dispositivo
  ✔ repetir la sincronización no duplica nada
  ✔ quitar en un dispositivo lo quita en el otro, sin resucitar
  ✔ con el servidor caído no se pierde nada y se sube al volver
  ✔ pasado el límite gratuito avisa y conserva lo local
  ✔ otra cuenta no ve nada de Ana
  ✔ opinión: Ana publica, Beto la ve y la reporta, Ana la borra
  ✔ salir limpia el dispositivo
  ✔ borrar la cuenta exige la contraseña y no deja rastro
✔ cuenta, sincronización entre dispositivos, sin conexión, aislamiento, opiniones y borrado
  ✔ móvil 360: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ tableta 820: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ ordenador 1440: las 11 páginas cargan sin errores ni desbordarse, en claro y oscuro
  ✔ buscador: orden por precio, cercanía y coste real; filtros; mapa con precios; sin XSS
  ✔ buscador: solo descarga las provincias necesarias, una vez cada una
  ✔ buscador: dirección inexistente, sugerencias con teclado y fuera de España
  ✔ caída del Ministerio: lo dice, se recupera y nunca da por actuales precios viejos
  ✔ respuesta incompleta del Ministerio: no se usa
  ✔ sin rutas ni mapa vectorial: línea recta y la lista funciona
  ✔ ubicación permitida, bloqueada y rechazada
  ✔ radar: sigue el movimiento y se para
  ✔ comparador: 4 como máximo, coste con y sin viaje, y vaciar
  ✔ calculadora: elige la de menor coste real y las cuentas cuadran
  ✔ historial: evolución, tendencia con fuente, y marcas de España solo al pedirlas
  ✔ favoritos: precio de ahora, cerradas y Ministerio caído
  ✔ alertas: objetivo, cualquier bajada, aviso único y borrar
  ✔ repostajes: validación, media oficial, consumo, CSV y borrar
  ✔ cuenta: vehículos, preferencias, descarga, borrado y servidor caído bien explicado
  ✔ opiniones: ficha con horario; con el servidor caído no se finge que se publica
  ✔ inicio: oportunidad con cifras y fecha; formulario; menú con teclado; enlaces antiguos
  ✔ sin conexión: la web abre con el service worker y conserva la fecha de los precios
  ✔ rendimiento: resultados en menos de 3 s y poco peso propio
  ✔ una provincia vecina caída: se ven las demás y se avisa de que falta
  ✔ el Ministerio se queda colgado: a los 8 s se enseña lo guardado, con aviso
  ✔ el Ministerio contesta con precios viejos, sin fecha válida o del futuro
  ✔ las de venta restringida se marcan y no cuentan como la más barata
  ✔ sin acceso externo inesperado: solo los servicios declarados
  ✔ dirección que no existe en /LitroGo/: la página 404 sale con su aspecto y sus enlaces
  ✔ calculadora sin rutas: el desvío usa la distancia estimada por carretera, no la línea recta
  ✔ después de publicar una versión nueva, la siguiente visita ya la usa entera
  ✔ sin conexión: se abre también una página que nunca se había visitado
  ✔ un doble clic no crea dos alertas iguales, y otra distinta sí se puede
  ✔ el campo de dirección marca el foco
✔ web
ℹ pass 43
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local min

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:ministerio
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:16:04.250Z
✔ listado completo: tamaño, fecha, sin duplicados y precios razonables
✔ provincia e histórico por municipio y combustible
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local pho

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:photon
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:16:23.825Z
✔ direcciones (Photon)
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local osrm

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:osrm
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:16:50.288Z
✔ distancias por carretera (OSRM)
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local imp

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:importacion
ENTORNO PG_PRUEBAS=(puesta)
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:19:23.925Z
Base de datos: PostgreSQL 17.12
   {"ok":true,"fecha":"2026-12-30T11:19:44.000Z","descartadas":1,"cambios":39212,"precios":39212,"retiradas":0,"estaciones":11459,"avisadas":0,"push":0,"caducadas":0,"fallidas":0,"ms":20577}
✔ la función descarga del Ministerio de verdad y publica todas las gasolineras
✔ todos los precios cambiados y tres ejecuciones a la vez; después, listas cortadas y fallos a medias, también de PostgreSQL
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local push

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:push
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:19:23.918Z
✔ 1. Chrome se registra en Google y LitroGo guarda la suscripción
   aviso recibido: Bajada de precio | REPSOL: 1,450 €/L (tu objetivo: 1,500 €/L)
✔ 2. se cumple la alerta y el aviso llega de verdad a Chrome
✔ 3. el navegador se da de baja sin avisar: Google la da por caducada y se borra
✔ 4. LitroGo se vuelve a registrar y el aviso llega a la suscripción nueva
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local pub

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:publicada
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:17:31.881Z
✔ todas las rutas y los archivos que enlazan existen; lo que no existe da 404
﹣ la versión publicada es la de esta carpeta # PUBLICADA OTRA VERSIÓN: difieren js/comun.js, js/principal.js, js/nube.js, js/herramientas.js, sw.js, css/estilos.css. Estas pruebas valen para la publicada, no para esta carpeta
   móvil: Precios oficiales del 30/12/2026 12:17
  ✔ móvil: las páginas abren sin errores y el buscador da precios reales
   tableta: Precios oficiales del 30/12/2026 12:17
  ✔ tableta: las páginas abren sin errores y el buscador da precios reales
   ordenador: Precios oficiales del 30/12/2026 12:17
  ✔ ordenador: las páginas abren sin errores y el buscador da precios reales
✔ en Chrome
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 1
ℹ todo 0
SALIDA 0
```

### Local rama

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:publicada
ENTORNO PUBLICADA=http://localhost:50296/LitroGo/
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:20:45.010Z
✔ todas las rutas y los archivos que enlazan existen; lo que no existe da 404
✔ la versión publicada es la de esta carpeta
   ordenador: Precios oficiales del 30/12/2026 12:20
   móvil: Precios oficiales del 30/12/2026 12:20
  ✔ móvil: las páginas abren sin errores y el buscador da precios reales
   tableta: Precios oficiales del 30/12/2026 12:20
  ✔ tableta: las páginas abren sin errores y el buscador da precios reales
  ✔ ordenador: las páginas abren sin errores y el buscador da precios reales
✔ en Chrome
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
SALIDA 0
```

### Local sup

```
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
ORDEN npm run test:supabase
ENTORNO
SISTEMA Windows 10.0.26300, Node 26.14.0
FECHA 2026-12-30T11:18:05.080Z
﹣ están aplicadas todas las migraciones, en su última versión # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ quitar un vehículo conserva sus repostajes # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ los precios publicados son todos de la misma importación y recientes # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ un visitante no lee datos privados ni usa funciones del servidor; un usuario tampoco # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ cada usuario solo ve, cambia y borra lo suyo # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ el límite de favoritos de la cuenta gratuita # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ exportar trae solo lo propio y borrar la cuenta lo borra todo # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ no queda ningún dato de prueba en el proyecto # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
ℹ pass 0
ℹ fail 0
ℹ cancelled 0
ℹ skipped 8
ℹ todo 0
SALIDA 0
```

### GitHub pruebas.yml

```
URL https://github.com/Eldaannn23/LitroGo/actions/runs/52738462363
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
EVENTO push
FECHA 2026-12-30T11:15:22Z
TRABAJO Seguridad | success | ubuntu-24.04 | RESULTADO aprobada · 7 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Enlaces y archivos | success | ubuntu-24.04 | RESULTADO aprobada · 7 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO npm test | success | ubuntu-24.04 | RESULTADO aprobada · 230 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO npm audit | success | ubuntu-24.04 | RESULTADO aprobada · 0 vulnerabilidades · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO npm run test:tipos | success | ubuntu-24.04 | RESULTADO aprobada · termina bien · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Migraciones, permisos y concurrencia (PostgreSQL 15) | success | ubuntu-24.04 | RESULTADO aprobada · 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Programación con pg_cron, pg_net y Vault (base de Supabase 17.12.0.013) | success | ubuntu-24.04 | RESULTADO aprobada · 10 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Migraciones, permisos y concurrencia (PostgreSQL 18) | success | ubuntu-24.04 | RESULTADO aprobada · 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Migraciones, permisos y concurrencia (PostgreSQL 17) | success | ubuntu-24.04 | RESULTADO aprobada · 78 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Programación con pg_cron, pg_net y Vault (base de Supabase 15.20.0.013) | success | ubuntu-24.04 | RESULTADO aprobada · 10 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO RESULTADOS.md es de este código | skipped | ubuntu-24.04 | 
```

### GitHub servicios-externos.yml

```
URL https://github.com/Eldaannn23/LitroGo/actions/runs/52738462308
COMMIT cfadcbc1ccbb72ae280c8a3f2867a2dbb640f664
EVENTO push
FECHA 2026-12-30T11:15:22Z
TRABAJO npm audit | success | ubuntu-24.04 | RESULTADO aprobada · 0 vulnerabilidades · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Google FCM / Ejecutar (no certifica) | success | ubuntu-24.04 | RESULTADO aprobada · 4 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO OSRM / Ejecutar (no certifica) | success | ubuntu-24.04 | RESULTADO aprobada · 1 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Ministerio / Ejecutar (no certifica) | success | ubuntu-24.04 | RESULTADO no-comprobada · 0 aprobadas, 0 fallidas, 2 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Importación real / Ejecutar (no certifica) | success | ubuntu-24.04 | RESULTADO no-comprobada · 0 aprobadas, 0 fallidas, 2 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Web publicada / Ejecutar (no certifica) | success | ubuntu-24.04 | RESULTADO no-comprobada · 1 aprobadas, 0 fallidas, 4 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO Photon / Ejecutar (no certifica) | success | ubuntu-24.04 | RESULTADO aprobada · 1 aprobadas, 0 fallidas, 0 omitidas, 0 canceladas · código 968fe15ef9c1b767c43ac07fa0a8960b3b57d62c2232e6193794549095ddfff9
TRABAJO OSRM / Comprobado | success | ubuntu-24.04 | 
TRABAJO Photon / Comprobado | success | ubuntu-24.04 | 
TRABAJO Importación real / Comprobado | skipped | ubuntu-24.04 | 
TRABAJO Ministerio / Comprobado | skipped | ubuntu-24.04 | 
TRABAJO Google FCM / Comprobado | success | ubuntu-24.04 | 
TRABAJO Web publicada / Comprobado | skipped | ubuntu-24.04 | 
```

<!-- fin de la parte generada -->

## Fallos corregidos en la última auditoría

Cada prueba fallaba con el código anterior y pasa con el corregido.

| Fallo | Prueba |
| --- | --- |
| Este informe aceptaba una orden con argumentos añadidos (`-- --test-name-pattern=…`) y no miraba `NODE_OPTIONS`: una ejecución parcial podía salir como completa. Ahora solo se lanza la orden exacta, con el entorno limpio, y se comprueba que están todas las pruebas | `informe` |
| Lo ejecutado y aprobado en GitHub salía como NO EJECUTADA, y no se decía el commit ni el entorno de cada prueba | `informe` |
| Las cifras de la tabla se podían cambiar a mano en algunas columnas sin que se notara. Ahora el informe se vuelve a escribir entero desde su detalle y tiene que salir idéntico | `informe` |
| `programar_importacion.sql` activaba `pg_cron` antes de comprobar el secreto, y al fallar decía que no había cambiado nada | `programar`, `extensiones/programar` |
| Si fallaba el último paso (Vault o la programación), el secreto se quedaba en una tabla temporal de la conexión | `programar`, `extensiones/programar` |
| Un error 500 cualquiera de la función se explicaba como «el secreto es correcto, faltan migraciones» | `programar`, `extensiones/programar` |
| Las claves del Supabase de pruebas estaban a la vista de `npm ci`, que ejecuta programas de otros | `informe` |
| Las imágenes de PostgreSQL de GitHub no estaban fijadas por su firma | `informe` |
| Si el navegador cancelaba o cambiaba la suscripción de avisos, no se volvía a crear y la persona dejaba de recibirlos sin saberlo | `recuperacion`, `con-internet/push` |
| Una ubicación que llegaba tarde pisaba la dirección que se acababa de escribir y dejaba bloqueado el botón «Mi ubicación» | `recuperacion` |
| El globo de la gasolinera elegida en el mapa no se abría, o se cerraba, si en ese momento llegaban las distancias por carretera | `recuperacion` |
| Un dato guardado en el navegador que estuviera dañado o fuera de otra versión dejaba páginas enteras sin funcionar en cada visita | `recuperacion` |
| `programar_importacion.sql`: al fallar, PostgreSQL apuntaba el secreto en sus registros; `pg_stat_statements` guardaba también el texto, y una dirección mal puesta se repetía en el mensaje | `programar`, `extensiones` |
| Al parar el radar enseguida, la pantalla del móvil se quedaba encendida | `recuperacion` |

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
| La función de Supabase podía ejecutarse fuera de la Unión Europea, donde el Ministerio corta la conexión, y el error del servicio de reserva tapaba el del principal | `programar`, `funcion-importar` |
| El resumen de GitHub (`resumen.sh`) daba por aprobada una prueba cancelada por agotar su tiempo (Node la cuenta aparte, con `fail 0`) y también una ejecución con cero pruebas. Ahora usa el mismo criterio que esta tabla | `informe` |
| Las pruebas de servicios de otros se lanzaban en los PR, y un Ministerio que no responde parecía un fallo del código | `informe` |
| Si fallaba uno de los dos servicios de mapas, no se sabía nada del otro | `con-internet/photon`, `con-internet/osrm` |
| Un aviso con el contenido `null` no enseñaba nada, y Chrome exige enseñar algo | `informe` |
| Los servicios externos compartían un trabajo con matriz y cinco salidas comunes. Ahora cada servicio es una llamada independiente con su propio resultado | `informe` |
| La prueba de avisos reales daba por «no comprobado» un envío que Google rechazaba por culpa de LitroGo. Reproducido con unas claves VAPID equivocadas: Google contesta 403, y ahora la prueba falla | `con-internet/push`, `informe` |
| Si una publicación no llegaba a hacerse y antes había otra con la misma fecha del Ministerio, la función contestaba que había ido bien, con los datos de la anterior | `funcion-importar` |
| El informe decía «Correcto» en `npm audit` junto a la descripción «Fallos conocidos en las librerías», y parecía que los había. Ahora sale la cifra que da `npm audit` | `informe` |
| Nada impedía enseñar en el informe la salida de otro código | `informe`, `npm run test:informe` |
| La prueba de Supabase real no comprobaba que el proyecto fuera de pruebas, dejaba una fila en `turnos`, callaba si no podía borrar a los usuarios de prueba y daba por aprobado el límite de favoritos sin haberlo mirado | `guion-supabase` |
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

## Lo que no comprueba ninguna prueba

- **Un proyecto real de Supabase**: su API, Auth, los correos, los límites de la Edge Function y **si el Ministerio acepta sus conexiones** (desde Fráncfort sí responde, pero no se ha probado desde Supabase). Falta un proyecto y sus claves.
- **La web publicada con esta versión**: GitHub Pages sirve `main`, que solo tiene la fase 1.
- Chrome en un móvil o una tableta físicos: se ha usado Chrome de escritorio con esos tamaños de pantalla.
- Avisos en Firefox, Safari y Edge.
- Comportamiento con muchas visitas a la vez.
- La política de privacidad: le faltan los datos del responsable y la revisión de un profesional.

Aparte, una revisión puntual con axe-core en las 12 páginas, en 360 y 1440 px, claro y oscuro: ningún problema detectado. No sustituye a una revisión con personas.
