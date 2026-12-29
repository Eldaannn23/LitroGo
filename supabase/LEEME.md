# LitroGo · Base de datos y cuentas (Supabase)

La web funciona sin esto. Cuando lo configures, aparecerá el inicio de sesión (opcional) en **Mi cuenta** y los datos de cada usuario se guardarán en la base de datos.

## Archivos

| Archivo | Para qué |
| --- | --- |
| `migraciones/20261110000001_esquema_inicial.sql` | Crea las 17 tablas, las funciones, los disparadores y toda la seguridad (RLS) |
| `migraciones/20261229000001_refuerzo_seguridad.sql` | Cierra permisos, corrige límites y consumo, y añade el registro de importaciones |
| `migraciones/20261230000001_importacion_atomica.sql` | Publica los precios de una sola vez: o todos o ninguno |
| `migraciones/20261231000001_revision_independiente.sql` | Exige que llegue exactamente lo anunciado, conserva los repostajes al quitar un coche y fija los permisos del servidor |
| `semillas.sql` | Rellena los catálogos: combustibles, servicios y límites por tipo de cuenta |
| `functions/importar-precios/index.ts` | Edge Function: descarga los precios del Ministerio y avisa de las alertas cumplidas |
| `migraciones/20261110000002_programar_importacion.sql` | Ejecuta la función cada 30 minutos |

## Puesta en marcha (unos 15 minutos)

1. **Crea el proyecto** en [supabase.com](https://supabase.com): New project → nombre `litrogo` → región **Central EU (Frankfurt)** o **West EU (Ireland)**.
2. **Crea las tablas**: SQL Editor → pega `migraciones/20261110000001_esquema_inicial.sql` → Run. Después, en este orden, `semillas.sql`, `migraciones/20261229000001_refuerzo_seguridad.sql`, `migraciones/20261230000001_importacion_atomica.sql` y `migraciones/20261231000001_revision_independiente.sql`. **Si ya tenías la base creada, ejecuta solo estos cuatro**: se pueden repetir sin perder datos, pero siempre los cuatro y en ese orden, porque los primeros vuelven a poner funciones antiguas. Despliega después la función nueva: la antigua ya no podrá importar y dará error, sin tocar los precios.
3. **Configura el correo**: Authentication → Sign In / Providers → Email: deja activada la confirmación del correo. En Authentication → URL Configuration pon la dirección donde publiques la web (por ejemplo `https://eldaannn23.github.io/LitroGo/`) en *Site URL* y en *Redirect URLs*.
4. **Importa los precios** (necesario para guardar favoritos y opiniones en la nube):
   - Edge Functions → Deploy a new function → nombre `importar-precios` → pega `functions/importar-precios/index.ts` → desactiva **Verify JWT** → Deploy.
   - Edge Functions → Secrets → añade `CRON_SECRET` con una cadena larga y aleatoria.
   - SQL Editor → abre `migraciones/20261110000002_programar_importacion.sql`, cambia la URL y el secreto y ejecútalo. Lanza la primera importación con la consulta del final del archivo.
5. **Conecta la web**: Project Settings → API Keys → copia la **Project URL** y la **Publishable key** (`sb_publishable_...`) en `js/config.js`.
6. **Publica la web** en `https://` (Netlify, Cloudflare Pages o GitHub Pages). Abierta con doble clic funciona el inicio de sesión, pero no los enlaces de confirmación ni los de recuperar la contraseña.

## Avisos con la web cerrada (opcional)

1. Genera un par de claves: `npx web-push generate-vapid-keys`.
2. Edge Functions → Secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_CONTACTO` (`mailto:` con tu correo).
3. Copia **solo la pública** en `VAPID_PUBLIC_KEY` de `js/config.js`. Hasta entonces, la web no ofrece esta opción.

## Comprobar que se importa

```sql
select * from public.importaciones order by id desc limit 10;
```

Si no aparece una fila nueva cada 30 minutos, mira los registros de la función. La columna `error` dice qué falló; mientras tanto siguen publicados los precios anteriores.

### Cómo se importa

La función divide la lista en lotes y los deja en una zona de espera que nadie puede leer. Cuando han llegado todos, `publicar_importacion()` los pasa a la vez en una transacción. Tienen que estar los lotes 1, 2... N, ni uno más ni uno menos, y sumar exactamente las estaciones y los precios anunciados. Dos importaciones a la vez se publican una detrás de otra, y la más vieja se rechaza. Si algo no cuadra o la lista es mucho más corta que la anterior (menos del 90 % de gasolineras o del 80 % de precios), no se publica nada. Una fecha que no existe (en marzo, de las 02:00 a las 02:59 de la noche del cambio de hora), futura o de hace más de un día tampoco se importa. En octubre, durante la hora repetida, se toma siempre la primera: ese rato puede salir algún `DATOS_ANTIGUOS` en el registro, y se arregla solo a las 03:00. Pasados dos días sin importar se acepta una lista más corta, por si el cambio fuera real.

## Probar tu proyecto real

**Estado a 29/12/2026:** la dirección de `js/config.js` (`gjhqdmklhvhwgcvamogo.supabase.co`) no existe en internet: el proyecto se borró o lleva tiempo en pausa. **Todavía no se ha probado LitroGo con ningún Supabase real.** Las pruebas normales usan PostgreSQL con las mismas reglas, pero no la API, Auth, los correos ni `pg_cron` de Supabase.

Hazlo en este orden, y no publiques la web con cuentas hasta terminarlo:

1. En [supabase.com/dashboard](https://supabase.com/dashboard), mira si el proyecto aparece en pausa. Si aparece, *Restore*. Si no, crea otro.
2. Crea **aparte un proyecto de pruebas**, sin usuarios reales, y aplícale los pasos 2 y 4 de la puesta en marcha.
3. Lanza las pruebas contra el de pruebas, con la orden de abajo o desde GitHub: Settings → Environments → `supabase-pruebas` → añade como secretos `SUPABASE_URL`, `SUPABASE_CLAVE_PUBLICA` y `SUPABASE_CLAVE_SERVIDOR`. Después, Actions → Servicios externos → Run workflow, y marca la casilla de Supabase. El botón sale cuando ese archivo está en `main`.
4. Tienen que salir **6 aprobadas y 0 omitidas**. Una prueba omitida no está aprobada.
5. Comprueba a mano, con un correo tuyo: registro y correo de confirmación, recuperar la contraseña, exportar tus datos y borrar la cuenta.
6. Espera una hora y mira que `public.importaciones` tiene dos filas nuevas sin error.
7. Repite los pasos 2 y 4 de la puesta en marcha en el proyecto definitivo, y pon su dirección y su clave **pública** en `js/config.js`.

```bash
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_CLAVE_PUBLICA=sb_publishable_... SUPABASE_CLAVE_SERVIDOR=sb_secret_... npm run test:supabase
```

Crea dos usuarios temporales sin enviar correos, comprueba migraciones, permisos, límites, vehículos, exportación y borrado, y los elimina. No cambia ningún precio. No guardes la clave secreta en ningún archivo del repositorio. No cubre los correos de confirmación y recuperación, `pg_cron` ni si la función cabe en los límites de tu plan: eso hay que verlo a mano.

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
