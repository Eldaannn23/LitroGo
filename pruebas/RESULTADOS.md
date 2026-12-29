# Resultados de las pruebas

Ejecutadas el 29 de diciembre de 2026 en Windows 11, con Node 26 y Google Chrome, sobre la rama `fase-04-auditoria-final`.

| Orden | Resultado | Real o simulado |
| --- | --- | --- |
| `npm ci` en una copia limpia | **Correcto** | — |
| `npm test` | **168 aprobadas, 0 fallos, 0 omitidas** | **Simulado**: Supabase, Ministerio y mapas, con la salida a internet bloqueada. Chrome, Deno y el código son los de verdad |
| `npm run test:postgres` | **59 aprobadas en cada uno: PostgreSQL 15, 17 y 18** | PostgreSQL **real**, con varias conexiones a la vez. **No es Supabase** |
| `npm run test:tipos` | **Sin errores** | Tipos de la Edge Function |
| `npm audit` | **0 fallos conocidos** | Librerías de la web y de las pruebas |
| `RELOJ=2026-10-25T00:30:00Z` y `RELOJ=2026-03-29T01:00:30Z` con `web.test.mjs` | **33 de 33 en las dos** | La hora repetida de octubre y recién saltada la de marzo |
| `npm run test:api` | **3 aprobadas** | Ministerio, Photon y OSRM **reales** |
| `npm run test:importacion` | **2 aprobadas** | Lista **real** del Ministerio y función real en PostgreSQL 17 **real**. No es Supabase |
| `npm run test:push` | **1 aprobada** | Aviso **real** por Google (FCM) a un Chrome temporal; la base de datos es simulada |
| `PUBLICADA=http://localhost…/LitroGo/ npm run test:publicada` | **5 aprobadas** | Esta rama, servida **en local** y con los servicios **reales**, en tamaño de móvil, tableta y ordenador |
| `npm run test:publicada` | **4 fallos, 1 omitida** | La web **publicada hoy** (rama `main`) no enseña precios y no tiene `repostajes.html`. Se arregla al publicar esta cadena de PR |
| `npm run test:supabase` | **NO EJECUTADA (6 omitidas)** | No hay credenciales y el proyecto de `js/config.js` no existe en internet. **Ningún Supabase real se ha probado** |

Además, una revisión puntual de accesibilidad con axe-core en las 11 páginas y la 404, en 360, 820 y 1440 px, claro y oscuro, con y sin datos: queda un aviso menor (la primera celda de la tabla del comparador está vacía).

En GitHub, el resultado de cada cambio está en la pestaña *Checks* de su Pull Request.

## Fallos reproducidos en la auditoría final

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

## No comprobado

- **Un proyecto real de Supabase**: su API, Auth, correos de confirmación y recuperación, `pg_cron`, Vault y los límites de la Edge Function (la memoria va justa, ver `supabase/LEEME.md`). Falta un proyecto y sus claves.
- **La web publicada con esta versión**: GitHub Pages sirve `main`, que no se ha tocado.
- El flujo `servicios-externos.yml` en GitHub: solo se puede lanzar cuando esté en `main`.
- Chrome en un móvil o una tableta físicos: se ha usado Chrome de escritorio con esos tamaños de pantalla.
- Avisos en Firefox, Safari y Edge.
- Comportamiento con muchas visitas a la vez.
- La política de privacidad: le faltan los datos del responsable y la revisión de un profesional.

## Detalle

### npm test

```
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
✔ programar la importación: no se ejecuta sin rellenar, y repetirla cambia los datos en vez de duplicarlos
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
   dos importaciones completas en 12473 ms (PostgreSQL en WebAssembly)
✔ importación del tamaño real: 11.500 gasolineras en 6 lotes
✔ alertas inteligentes: avisan una vez, repiten si baja más y se rearman si sube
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
✔ importa precios, descarta coordenadas imposibles y admite repetidas
✔ respuestas malas (caída, incompleta, sin fecha, antigua) no tocan los precios y quedan registradas
✔ se recupera en la siguiente ejecución y guarda el historial
✔ fallo a mitad (cualquier lote, la publicación, base caída): siguen los precios anteriores y la siguiente se recupera
✔ fechas del Ministerio imposibles o futuras no se importan
✔ una respuesta con fichas raras no tira la importación, y una fecha del año 26 no pasa por buena
✔ se publica pero la respuesta se pierde: se da por buena y sin error en el registro
✔ tres ejecuciones a la vez: acaban bien y los precios son de una sola lista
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
  ✔ sin conexión: se abre también una página que nunca se había visitado
  ✔ un doble clic no crea dos alertas iguales, y otra distinta sí se puede
  ✔ el campo de dirección marca el foco
✔ web
```

### npm run test:postgres (PostgreSQL 17; en 15 y 18 el resultado es el mismo)

```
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
✔ programar la importación: no se ejecuta sin rellenar, y repetirla cambia los datos en vez de duplicarlos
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
   dos importaciones completas en 8052 ms (PostgreSQL real)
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
✔ tope de repostajes con peticiones simultáneas (antes se podía saltar)
✔ tres reportes simultáneos ocultan la opinión (antes podía seguir publicada)
✔ el turno de avisos lo coge una sola de muchas ejecuciones simultáneas
```

### npm run test:api

```
✔ listado completo: tamaño, fecha, sin duplicados y precios razonables
✔ provincia e histórico por municipio y combustible
✔ direcciones y rutas
```

### npm run test:importacion

```
   {"ok":true,"fecha":"2026-12-29T22:14:40.000Z","descartadas":1,"cambios":39237,"precios":39237,"retiradas":0,"estaciones":11469,"avisadas":0,"push":0,"caducadas":0,"fallidas":0,"ms":7247}
✔ la función descarga del Ministerio de verdad y publica todas las gasolineras
✔ todos los precios cambiados y tres ejecuciones a la vez; después, listas cortadas y un fallo a medias
```

### npm run test:push

```
﹣ alerta → aviso real en Chrome → suscripción caducada real que se limpia → la web se vuelve a registrar # NO COMPROBADA: Chrome no ha podido registrarse en el servicio de avisos (tiempo agotado)
```

### Esta rama, en local y con servicios reales

```
✔ todas las rutas y los archivos que enlazan existen; lo que no existe da 404
✔ la versión publicada es la de esta carpeta
   móvil: Precios oficiales del 29/12/2026 23:14
  ✔ móvil: las páginas abren sin errores y el buscador da precios reales
   tableta: Precios oficiales del 29/12/2026 23:14
  ✔ tableta: las páginas abren sin errores y el buscador da precios reales
   ordenador: Precios oficiales del 29/12/2026 23:14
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
