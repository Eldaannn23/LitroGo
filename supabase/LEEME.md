# LitroGo · Base de datos y cuentas (Supabase)

La web funciona sin esto. Cuando lo configures, aparecerá el inicio de sesión (opcional) en **Mi cuenta** y los datos de cada usuario se guardarán en la base de datos.

## Archivos

| Archivo | Para qué |
| --- | --- |
| `migraciones/20261110000001_esquema_inicial.sql` | Crea las 17 tablas, las funciones, los disparadores y toda la seguridad (RLS) |
| `migraciones/20261229000001_refuerzo_seguridad.sql` | Cierra permisos, corrige límites y consumo, y añade el registro de importaciones |
| `migraciones/20261230000001_importacion_atomica.sql` | Publica los precios de una sola vez: o todos o ninguno |
| `migraciones/20261231000001_revision_independiente.sql` | Exige que llegue exactamente lo anunciado, conserva los repostajes al quitar un coche y fija los permisos del servidor |
| `migraciones/20270101000001_auditoria_final.sql` | Cierra límites que se saltaban con peticiones simultáneas, evita avisos dobles, corrige el historial y apunta las importaciones abandonadas |
| `migraciones/20270102000001_correcciones_finales.sql` | Revisa cada ficha y cada precio antes de escribir nada, y reserva cada aviso antes de enviarlo para que nunca salga dos veces |
| `semillas.sql` | Rellena los catálogos: combustibles, servicios y límites por tipo de cuenta |
| `functions/importar-precios/index.ts` | Edge Function: descarga los precios del Ministerio y avisa de las alertas cumplidas |
| `programar_importacion.sql` | Comprueba el secreto y programa la función cada 30 minutos. **Es el último paso** y lleva datos de tu proyecto: no es una migración |
| `reiniciar_esquema.sql` | **Borra todas las tablas y sus datos.** Solo para empezar de cero en un proyecto de pruebas |

## Puesta en marcha (unos 15 minutos)

1. **Crea el proyecto** en [supabase.com](https://supabase.com): New project → nombre `litrogo` → región **Central EU (Frankfurt)** o **West EU (Ireland)**. No elijas Londres ni Zúrich: el Ministerio no admite conexiones de fuera de la Unión Europea.
2. **Crea las tablas**: SQL Editor → pega `migraciones/20261110000001_esquema_inicial.sql` → Run. Después, en este orden, `semillas.sql`, `migraciones/20261229000001_refuerzo_seguridad.sql`, `migraciones/20261230000001_importacion_atomica.sql`, `migraciones/20261231000001_revision_independiente.sql`, `migraciones/20270101000001_auditoria_final.sql` y `migraciones/20270102000001_correcciones_finales.sql`. **Si ya tenías la base creada, ejecuta solo estos seis**: se pueden repetir sin perder datos, pero siempre los seis y en ese orden, porque los primeros vuelven a poner funciones antiguas. Cada archivo se aplica entero o nada. Despliega después la función y la web de esta misma versión: la función nueva necesita la última migración para enviar avisos, y la web nueva, para guardar alertas.
3. **Configura el correo**: Authentication → Sign In / Providers → Email: deja activada la confirmación del correo. En Authentication → URL Configuration pon la dirección donde publiques la web (por ejemplo `https://eldaannn23.github.io/LitroGo/`) en *Site URL* y en *Redirect URLs*.
4. **Importa los precios** (necesario para guardar favoritos y opiniones en la nube):
   - Edge Functions → Deploy a new function → nombre `importar-precios` → pega `functions/importar-precios/index.ts` → desactiva **Verify JWT** → Deploy.
   - Edge Functions → Secrets → añade `CRON_SECRET` con una cadena aleatoria de 32 caracteres o más (por ejemplo, la que da `node -e "console.log(crypto.randomUUID() + crypto.randomUUID())"`). `SUPABASE_URL`, la clave del servidor y `SB_REGION` (dónde se ejecuta) las pone Supabase solo: no las añadas.
   - SQL Editor → pega `programar_importacion.sql`, cambia las dos líneas marcadas con `<<<` (la URL y el mismo `CRON_SECRET`) y ejecútalo entero. No guardes en el repositorio el archivo ya rellenado. Primero revisa los valores; después activa `pg_net` y llama a la función para comprobar que el secreto es el mismo que `CRON_SECRET`; y solo si contesta bien activa `pg_cron`, guarda los valores en Vault y programa. Se puede repetir para cambiar los datos: siempre queda una sola programación.
     - **Si falla**, el mensaje dice qué pasa. Con los valores mal escritos no cambia nada. Si falla después (secreto distinto, función que no existe, que da error o que no contesta), lo único que puede quedar es la extensión `pg_net` activada, que por sí sola no hace nada. La programación que hubiera sigue como estaba.
     - **Dónde queda el secreto:** en Vault, cifrado. El archivo no lo deja en ninguna tabla. Tampoco sale en el resultado ni en los registros de PostgreSQL, tampoco cuando falla: por eso el fallo se lee en la tabla de resultados (`NO PROGRAMADA` y el motivo) y no como un error. Pero el SQL Editor guarda las consultas, así que borra esta al terminar; y si al rellenarlo rompes el SQL (por ejemplo, borrando una comilla) o cortas la ejecución, la consulta sí queda en los registros: en ese caso, cambia el secreto.
     - **Permisos:** ejecútalo en el SQL Editor, que usa el rol `postgres`. Ese rol puede activar las dos extensiones, programar tareas y escribir en Vault (`supabase_vault`, que Supabase ya trae activada). No hace falta dar permisos a nadie más: ni `anon` ni `authenticated` deben poder leer Vault o las tareas.
     - **Cambiar el secreto:** pon primero el nuevo en `CRON_SECRET` y ejecuta el archivo justo después. Mientras no coincidan, las llamadas programadas reciben un 401 y no importan nada; los precios publicados se quedan.
   - Lanza la primera importación con la consulta del final del archivo. Después mira `select * from importaciones order by id desc limit 5;`: tiene que haber una fila sin error y con más de 10.000 estaciones.
     - **El Ministerio solo admite conexiones desde la Unión Europea.** Comprobado el 30/12/2026 desde unos 25 países: responde en Alemania, Francia, Italia, Países Bajos, Polonia, Portugal o Suecia, y corta las de Estados Unidos, Reino Unido, Suiza y los demás. Por eso `programar_importacion.sql` pide que la función se ejecute en Fráncfort. Si la lanzas de otra forma, añade la cabecera `x-region: eu-central-1`. Aun así, falta verlo funcionar en un proyecto real: mira que en `importaciones.error` no haya fallos de conexión.
5. **Conecta la web**: Project Settings → API Keys → copia la **Project URL** y la **Publishable key** (`sb_publishable_...`) en `js/config.js`.
6. **Publica la web** en `https://` (Netlify, Cloudflare Pages o GitHub Pages). Abierta con doble clic funciona el inicio de sesión, pero no los enlaces de confirmación ni los de recuperar la contraseña.

## Avisos con la web cerrada (opcional)

1. Genera un par de claves: `npx web-push generate-vapid-keys`. Guárdalas solo en Supabase: las pruebas crean las suyas en cada ejecución y las tiran. Si las cambias, los dispositivos ya registrados dejan de recibir avisos hasta que vuelvan a abrir la web.
2. Edge Functions → Secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_CONTACTO` (`mailto:` con tu correo).
3. Copia **solo la pública** en `VAPID_PUBLIC_KEY` de `js/config.js`. Hasta entonces, la web no ofrece esta opción.

## Comprobar que se importa

```sql
select * from public.importaciones order by id desc limit 10;
```

Si no aparece una fila nueva cada 30 minutos, mira los registros de la función. La columna `error` dice qué falló; mientras tanto siguen publicados los precios anteriores. Una fila que empieza por `ABANDONADA` es una importación que se cortó a medias; la siguiente la limpia sola.

### Cómo se importa

La función divide la lista en lotes y los deja en una zona de espera que nadie puede leer. Cuando han llegado todos, `publicar_importacion()` los pasa a la vez en una transacción. Tienen que estar los lotes 1, 2... N, ni uno más ni uno menos, y sumar exactamente las estaciones y los precios anunciados. Dos importaciones a la vez se publican una detrás de otra, y la más vieja se rechaza. Si algo no cuadra o la lista es mucho más corta que la anterior (menos del 90 % de gasolineras o del 80 % de precios), no se publica nada. Una fecha que no existe (en marzo, de las 02:00 a las 02:59 de la noche del cambio de hora), futura o de hace más de un día tampoco se importa. En octubre, durante la hora repetida, se toma siempre la primera: ese rato puede salir algún `DATOS_ANTIGUOS` en el registro, y se arregla solo a las 03:00. Pasados dos días sin importar se acepta una lista más corta, por si el cambio fuera real.

Si se publica pero se pierde la respuesta, la función lo comprueba en el registro antes de darlo por fallido. 
Antes de escribir nada, la base revisa todas las fichas y todos los precios. Si algo no vale, el error dice qué es: `ESTACION_NO_VALIDA`, `COMBUSTIBLE_DESCONOCIDO`, `PRECIO_NO_VALIDO` o `IMPORTACION_INCOHERENTE` (no llega lo anunciado). La función ya descarta los datos malos del Ministerio; esto es la segunda barrera.

### Cómo se envían los avisos

- Solo envía avisos la ejecución que tiene el **turno**. Dura 60 segundos y se renueva con cada lote de diez. Quien lo pierde se para.
- Cada aviso se **reserva** en la base antes de enviarlo. Aunque una ejecución se quede colgada y despierte más tarde, nadie más habrá mandado esos avisos.
- Si el servicio de avisos rechaza uno, se reintenta en la siguiente importación. Si **no contesta** en 10 segundos o la función se corta, no se sabe si salió: no se repite hasta pasadas 24 horas. Es a propósito: se prefiere perder un aviso a mandarlo dos veces.
- A los 100 segundos no se empiezan más lotes (Supabase corta a los 150 en el plan gratuito). Los que faltan salen en la siguiente.

La respuesta de la función lo cuenta: `push` (enviados), `caducadas` (dispositivos borrados), `fallidas`, `inciertas` y `pendientes`.

Medido el 29/12/2026 con la lista real (unas 11.470 gasolineras y 39.200 precios) en un ordenador, **no en Supabase**: menos de 0,5 s de procesador, unos 145 MB de memoria en la función y unos 2,5 s en `publicar_importacion()`. El plan gratuito permite 2 s y 256 MB. Si el mismo proceso hace varias importaciones seguidas, la memoria sube hasta unos 300 MB y ahí se queda (no es una fuga, tarda en limpiarse): con una cada 30 minutos no debería pasar, pero no la lances a mano muchas veces seguidas y mira el consumo real en Edge Functions → importar-precios → Metrics.

## Probar tu proyecto real

**Estado a 29/12/2026:** la dirección de `js/config.js` (`gjhqdmklhvhwgcvamogo.supabase.co`) no existe en internet: el proyecto se borró o lleva tiempo en pausa. **Todavía no se ha probado LitroGo con ningún Supabase real.** Las pruebas normales usan PostgreSQL con las mismas reglas, pero no la API, Auth, los correos ni `pg_cron` de Supabase.

Hazlo en este orden, y no publiques la web con cuentas hasta terminarlo:

1. En [supabase.com/dashboard](https://supabase.com/dashboard), mira si el proyecto aparece en pausa. Si aparece, *Restore*. Si no, crea otro.
2. Crea **aparte un proyecto de pruebas**, sin usuarios reales, y aplícale los pasos 2, 3 y 4 de la puesta en marcha.
3. Lanza las pruebas contra el de pruebas, con la orden de abajo o desde GitHub: Settings → Environments → `supabase-pruebas` → añade como secretos `SUPABASE_URL`, `SUPABASE_CLAVE_PUBLICA` y `SUPABASE_CLAVE_SERVIDOR`. Después, Actions → Supabase real → Run workflow, y espera a que termine. El botón sale cuando ese archivo está en `main`.
4. Tienen que salir **8 aprobadas y 0 omitidas**. Una prueba omitida no está aprobada, y sin las tres claves no se ejecuta ninguna. Dos de ellas necesitan precios: lanza antes la función `importar-precios`.
5. Comprueba a mano, con un correo tuyo: registro y correo de confirmación, recuperar la contraseña, exportar tus datos y borrar la cuenta. Para hacerlo, pon en tu copia local de `js/config.js` la dirección y la clave **pública** del proyecto de pruebas, sin subirlo, y añade `http://localhost:8080` a *Redirect URLs*.
6. Espera una hora y mira que `public.importaciones` tiene dos filas nuevas sin error, y que `select * from cron.job_run_details order by start_time desc limit 5;` no da fallos.
7. Repite los pasos 2, 3 y 4 de la puesta en marcha en el proyecto definitivo, con un `CRON_SECRET` distinto, y pon su dirección y su clave **pública** en `js/config.js`.

```bash
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_CLAVE_PUBLICA=sb_publishable_... SUPABASE_CLAVE_SERVIDOR=sb_secret_... npm run test:supabase
```

Antes de escribir nada comprueba que el proyecto es de pruebas: se niega si es el de `js/config.js` o si tiene cualquier cuenta que no sea suya. Por eso, si repites las pruebas después del paso 5, borra antes la cuenta que creaste a mano (Authentication → Users).

Crea dos usuarios temporales sin enviar correos, comprueba migraciones, permisos, límites, vehículos, exportación y borrado, y los elimina; si algo no se puede borrar, falla y lo dice. Los de una ejecución que se cortó se borran en la siguiente. No cambia ningún precio, y no escribe la dirección ni las claves en los registros. No guardes la clave secreta en ningún archivo del repositorio. No cubre los correos de confirmación y recuperación, `pg_cron` ni si la función cabe en los límites de tu plan: eso hay que verlo a mano.

**Nunca** pongas la **Secret key** (`sb_secret_...`) ni la `service_role` en `js/config.js`: se saltan todas las reglas. La web lo detecta y se niega a usarla.

## Qué se sincroniza

| Dato | Sin cuenta | Con cuenta |
| --- | --- | --- |
| Favoritos, alertas, repostajes, vehículos, nombre y preferencias | En este navegador | En la cuenta, en todos los dispositivos |
| Opiniones | Solo las ves tú | Públicas, con el nombre que elijas |
| Comparador, última búsqueda, calculadora | En este navegador | En este navegador (no son datos personales) |

La primera vez que entras en un dispositivo, lo que tenías guardado en él se suma a tu cuenta. Al cerrar sesión, los datos personales se borran de ese dispositivo y siguen en la cuenta.

## Pruebas en local

Desde la carpeta principal: `npm install` y `npm test` (ver el `README.md`). `npm test` no toca ningún proyecto de Supabase real.
