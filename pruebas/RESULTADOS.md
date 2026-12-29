# Resultados de las pruebas

Ejecutadas el 29 de diciembre de 2026 en Windows 11, con Node 26 y Google Chrome, sobre la rama `fase-03-revision-independiente`.

| Orden | Resultado | Qué significa |
| --- | --- | --- |
| `npm test` | **131 aprobadas, 0 fallos** | Con la salida a internet bloqueada. Supabase, el Ministerio y los mapas son simulados |
| `npm run test:postgres` | **43 aprobadas, 0 fallos** | PostgreSQL 18 **real**, con varias conexiones a la vez. **No es Supabase** |
| `npm run test:tipos` | **Sin errores** | Tipos de la Edge Function |
| `npm audit` | **0 fallos conocidos** | Librerías de la web y de las pruebas |
| `RELOJ=2026-10-25T00:30:00Z` y `RELOJ=2026-03-29T01:00:30Z` con `web.test.mjs` | **30 de 30 en las dos** | La hora repetida de octubre y recién saltada la de marzo |
| `npm run test:api` | **3 aprobadas** | Ministerio, Photon y OSRM **reales** |
| `npm run test:push` | **1 aprobada** | Aviso **real** por Google (FCM) a un Chrome temporal; la base de datos es simulada |
| `PUBLICADA=http://localhost…/LitroGo/ npm run test:publicada` | **5 aprobadas** | Esta rama, servida **en local** con las mismas rutas que GitHub Pages y con los servicios reales, en tamaño de móvil, tableta y ordenador |
| `npm run test:publicada` | **4 fallos, 1 omitida** | La web **publicada hoy** (rama `main`) no enseña precios y no tiene `repostajes.html`. Se arregla al publicar esta cadena de PR |
| `npm run test:supabase` | **NO EJECUTADA (6 omitidas)** | No hay credenciales y el proyecto de `js/config.js` no existe en internet (NXDOMAIN). **Ningún Supabase real se ha probado** |

En GitHub, el resultado de cada cambio está en la pestaña *Checks* de su Pull Request.

## Fallos reproducidos antes de corregirlos

| Fallo | Prueba |
| --- | --- |
| `29/03/2026 02:30:00` se guardaba como las 03:30 | `unitarias`, `funcion-importar` |
| Se publicaba con los lotes 1 y 3 de 2, con repetidas o sin ningún precio | `importacion` |
| Quitar un vehículo borraba sus repostajes de la cuenta | `base-datos`, `revision` |
| Los otros 9 de `revision.test.mjs` | Fallaban las 9 con el código anterior |

## No comprobado

- **Un proyecto real de Supabase**: su API, Auth, correos de confirmación y recuperación, `pg_cron` y los límites de la Edge Function. Falta un proyecto y sus claves.
- **La web publicada con esta versión**: GitHub Pages sirve `main`, que no se ha tocado.
- El flujo `servicios-externos.yml` en GitHub: solo se puede lanzar cuando esté en `main`.
- Chrome en un móvil o una tableta físicos: se ha usado Chrome de escritorio con esos tamaños de pantalla.
- Avisos en Firefox, Safari y Edge.
- Comportamiento con muchas visitas a la vez.
- La política de privacidad: le faltan los datos del responsable y la revisión de un profesional.

## Detalle

### npm test

```
✔ avisa a quien toca, retira suscripciones caducadas y no da por avisado a quien no lo recibió
✔ muchas alertas sin dispositivo no tapan las que sí hay que avisar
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
   dos importaciones completas en 15230 ms (PostgreSQL en WebAssembly)
✔ importación del tamaño real: 11.500 gasolineras en 6 lotes
✔ alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube
✔ RGPD: exportar solo lo propio y borrar la cuenta sin dejar rastro
✔ la migración de refuerzo se puede repetir y el reinicio deja todo limpio
✔ quitar un vehículo conserva sus repostajes; borrar la cuenta sigue borrándolo todo
✔ la función del servidor funciona aunque el proyecto no abra nada a service_role por defecto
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
✔ sin el secreto correcto no hace nada
✔ importa precios, descarta coordenadas imposibles y admite repetidas
✔ respuestas malas (caída, incompleta, sin fecha, antigua) no tocan los precios y quedan registradas
✔ se recupera en la siguiente ejecución y guarda el historial
✔ fallo a mitad (cualquier lote, la publicación, base caída): siguen los precios anteriores y la siguiente se recupera
✔ fechas del Ministerio imposibles o futuras no se importan
✔ el guion de Supabase pasa contra el simulador, lo dice, y no deja usuarios
✔ sin credenciales no se da por aprobado: sale como omitido
✔ falta un lote, sea cual sea
✔ números fuera de rango: no se admiten al cargar ni, si estuvieran, al publicar
✔ lote repetido: el mismo no hace nada; con otro contenido se rechaza y se queda el primero
✔ lotes vacíos, que no son una lista o de una importación que no existe
✔ las estaciones y los precios no son los anunciados
✔ anuncios sin sentido: sin precios, sin lotes, más lotes que estaciones
✔ un dato imposible en el último lote deshace también lo de los primeros
✔ fechas: vacía, futura, de hace más de un día o anterior a lo publicado
✔ descartar no toca lo publicado, y una importación abandonada no estorba a la siguiente
✔ los lotes pueden llegar desordenados; al publicar todo cambia a la vez y no quedan restos
✔ misma fecha con un precio menos: no se queda el de antes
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
✔ web
```

### npm run test:postgres

```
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
   dos importaciones completas en 7001 ms (PostgreSQL real)
✔ importación del tamaño real: 11.500 gasolineras en 6 lotes
✔ alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube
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
✔ un dato imposible en el último lote deshace también lo de los primeros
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
```

### npm run test:api

```
✔ listado completo: tamaño, fecha, sin duplicados y precios razonables
✔ provincia e histórico por municipio y combustible
✔ direcciones y rutas
```

### npm run test:push

```
   aviso recibido: Bajada de precio | REPSOL: 1,450 €/L (tu objetivo: 1,500 €/L)
✔ alerta → aviso real en Chrome → suscripción caducada real que se limpia → la web se vuelve a registrar
```

### Esta rama, en local y con servicios reales

```
✔ todas las rutas y los archivos que enlazan existen; lo que no existe da 404
✔ la versión publicada es la de esta carpeta
   móvil: Precios oficiales del 29/12/2026 22:15
  ✔ móvil: las páginas abren sin errores y el buscador da precios reales
   ordenador: Precios oficiales del 29/12/2026 22:15
   tableta: Precios oficiales del 29/12/2026 22:15
  ✔ tableta: las páginas abren sin errores y el buscador da precios reales
  ✔ ordenador: las páginas abren sin errores y el buscador da precios reales
✔ en Chrome
```

### npm run test:publicada (la web publicada hoy)

```
✖ todas las rutas y los archivos que enlazan existen; lo que no existe da 404
﹣ la versión publicada es la de esta carpeta # PUBLICADA OTRA VERSIÓN: difieren js/comun.js, js/principal.js, js/nube.js, js/herramientas.js, sw.js, css/estilos.css. Estas pruebas valen para la publicada, no para esta carpeta
  ✖ móvil: las páginas abren sin errores y el buscador da precios reales
  ✖ tableta: las páginas abren sin errores y el buscador da precios reales
  ✖ ordenador: las páginas abren sin errores y el buscador da precios reales
✖ en Chrome
✖ móvil: las páginas abren sin errores y el buscador da precios reales
✖ tableta: las páginas abren sin errores y el buscador da precios reales
✖ ordenador: las páginas abren sin errores y el buscador da precios reales
```

### npm run test:supabase

```
﹣ están aplicadas todas las migraciones, en su última versión # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ quitar un vehículo conserva sus repostajes # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ los precios publicados son todos de la misma importación y recientes # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ un visitante no lee datos privados ni usa funciones del servidor; un usuario tampoco # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ cada usuario solo ve, cambia y borra lo suyo # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
﹣ exportar trae solo lo propio y borrar la cuenta lo borra todo # NO EJECUTADA: faltan SUPABASE_URL, SUPABASE_CLAVE_PUBLICA y SUPABASE_CLAVE_SERVIDOR
```
