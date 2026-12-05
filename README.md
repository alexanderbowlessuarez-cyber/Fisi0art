# FisiOart — sitio web y reservas en línea

Sitio web de FisiOart, en español, con un sistema de reservas que los pacientes pueden usar desde cualquier dispositivo y una agenda para el personal en `/admin`.
No necesita librerías: solo **Node.js 18 o superior**.

## Cómo verlo

- **Vista rápida (demostración):** abre `public/index.html` con doble clic. Todo el sitio funciona, pero las reservas se guardan solo en ese navegador; la clínica no las recibe.
- **Sitio real con reservas:**

```bash
ADMIN_PASSWORD="elige-una-contraseña-segura" node server.js
# → http://localhost:3000        sitio público
# → http://localhost:3000/admin  agenda del personal (entra con ADMIN_PASSWORD)
```

Variables de entorno: `PORT` (por defecto 3000), `ADMIN_PASSWORD` (obligatoria para /admin), `DATA_DIR` (por defecto `./data`).

## Cambia tus datos — `config.json`

El servidor vuelve a leer `config.json` cada vez que lo guardas; no hace falta reiniciarlo.
Si vas a usar la vista de demostración, ejecuta `node build-demo.js` después de editarlo.

- **business**: teléfono, WhatsApp, correo, dirección, enlace de Google Maps, Instagram y Facebook. **Ahora mismo son datos de ejemplo**: reemplázalos. Los campos vacíos no se muestran en el sitio.
- **timezone**: zona horaria de la clínica (por ejemplo `America/Bogota`, `America/Mexico_City`, `Europe/Madrid`).
- **slotMinutes**: cada cuántos minutos se ofrece una hora de inicio (30 = 08:00, 08:30, …).
- **minNoticeHours** / **maxDaysAhead**: con cuánta antelación mínima y hasta cuántos días adelante se puede reservar.
- **closedDates**: festivos o días cerrados (`AAAA-MM-DD`).
- **pools**: cuántas citas pueden ocurrir a la vez. `clinic: 2` significa dos fisioterapeutas, así que dos pacientes pueden coincidir. `group: 15` es el cupo de cada clase grupal.
- **services**: nombre y descripción (`es`), `duration` en minutos, `price` opcional (texto), el `pool` que usa y su `schedule`.
  En `schedule`, cada clave es un día de la semana (**0 = domingo, 1 = lunes … 6 = sábado**) con una lista de rangos `[desde, hasta]`.
  Una clase grupal usa `"step": 60` y un único rango de una hora, así que tiene exactamente un horario.

Los servicios y horarios incluidos son **de ejemplo**. Pon tus horarios reales.

## Cómo funciona la reserva

1. El paciente elige un servicio, luego un día (solo se pueden pulsar los días en que se ofrece ese servicio) y una hora libre, y escribe su nombre y teléfono (correo y notas son opcionales).
2. El servidor vuelve a comprobar el cupo en el momento de reservar, así que nunca se sobrevende un horario. El paciente recibe un código de reserva y un archivo para añadir la cita a su calendario.
3. El personal ve todas las reservas en `/admin`. Puede filtrar, buscar, llamar o escribir por WhatsApp al paciente, marcar la cita como atendida o no asistió, cancelarla (lo que libera el horario) y exportar a CSV.

Las reservas se guardan en `data/bookings.json`; haz copias de seguridad de ese archivo.

## Cuentas de pacientes

- Desde **Mi cuenta** (arriba a la derecha) el paciente puede crear una cuenta con nombre, teléfono, correo opcional y contraseña, o iniciar sesión con su teléfono o correo.
- También puede crearla al reservar, marcando «Crear una cuenta con estos datos».
- Con la sesión iniciada, el formulario de reserva se completa solo. En «Mi cuenta» ve sus próximas citas, puede cancelarlas y editar sus datos.
- Reservar sin cuenta sigue funcionando igual.
- En la agenda del personal, las reservas hechas con cuenta muestran «Con cuenta», y las que canceló el paciente dicen «Cancelada por el paciente».
- Las cuentas se guardan en `data/users.json` (las contraseñas, cifradas con scrypt) y las sesiones en `data/sessions.json`. Haz copias de seguridad junto con `data/bookings.json`.
- Los códigos de reserva tienen el formato **FA-1234**.

## Sedes

Las sedes salen de `business.locations` en `config.json`: nombre (`label`), dirección, enlace de Google Maps y `capacity`.
Cada sede tiene sus propios fisioterapeutas, así que el cupo se cuenta por separado: `"capacity": { "clinic": 3, "group": 15 }` significa 3 pacientes a la vez en esa sede y 15 personas por clase grupal en esa sede.
Una cita en la sede central no ocupa horario en la segunda sede.
Al reservar, el paciente elige primero la sede y luego el servicio. La agenda del personal permite filtrar por sede.
Los horarios de cada servicio (`schedule`) son por ahora los mismos en las dos sedes.

## Editar el sitio desde el panel

En `/admin`, la pestaña **Sitio web** permite cambiar el sitio sin tocar archivos:

- **Textos** de cada sección (inicio, cifras, servicios, enfoque, grupos, sedes, reserva, Instagram, preguntas frecuentes y contacto). Un campo vacío vuelve al texto original; en el título principal, `*palabra*` la resalta en color; una pregunta frecuente vacía se oculta.
- **Fotos**: foto principal, enfoque, grupos y eventos. Se achican solas a 1600 px y se guardan en `public/uploads/`.
- **Servicios y horarios**: nombre, descripción, precio, duración, tipo (individual o clase grupal), visible o no, y el horario de cada día (`08:00-12:00, 14:00-18:00`).
- **Sedes**: nombre, dirección, enlace de Google Maps, máximo de reservas por horario (3 por defecto) y cupo por clase. Al renombrar una sede, sus reservas se actualizan.
- **Contacto**: teléfono, WhatsApp, correo, Instagram, Facebook y TikTok.
- **Reglas de reserva**: anticipación mínima, hasta cuántos días se puede reservar, intervalo entre horarios y días cerrados.

Todo se guarda en `config.json`. Antes de cada guardado se hace una copia en `data/config-backups/` (se conservan las últimas 30), por si necesitas volver atrás. El servidor revisa todos los datos antes de guardarlos.

## Agenda en Google Sheets

Cada reserva web se anota sola en una planilla de Google Sheets, con el mismo formato que la agenda de la clínica: un bloque por día, una fila por hora y 5 columnas de pacientes, con las horas sin atención en gris.

- Se crea **una pestaña por sede**: `WEB · SEDE CENTRAL`, `WEB · SEGUNDA SEDE`, y así. Las pestañas que ya tienes (por ejemplo `CENTRAL 2026`) no se tocan.
- En la celda va el nombre del paciente; si la hora no es en punto, se agrega como ustedes la escriben («Daniel Gonzales 2:30»). En la **nota de la celda** van el código (FA-1234), el servicio, el teléfono, el correo y la nota del paciente.
- El sitio solo escribe en celdas vacías: usa la primera columna libre de esa hora.
- Si el paciente **cancela** o **cambia** la cita, o el personal la cancela en el panel, la celda se borra o se mueve. Si alguien ya editó esa celda a mano, el sitio no la borra.
- La planilla se puede editar normalmente: anotar pacientes de mostrador, pintar celdas, etc.
- Importante: lo que se escribe a mano en la planilla **no bloquea** horarios en la web. Para cerrar horarios usa «Días cerrados» o los horarios de los servicios en el panel.

### Conectarla (una sola vez)

1. **La planilla debe ser de Google Sheets**, no un archivo .xlsm abierto en Sheets. Si arriba dice «.XLSM», ve a *Archivo → Guardar como Hojas de cálculo de Google* y usa la copia nueva.
2. Entra a <https://console.cloud.google.com>, crea un proyecto (por ejemplo «FisiOart») y activa **Google Sheets API** (*APIs y servicios → Biblioteca*).
3. En *APIs y servicios → Credenciales → Crear credenciales → Cuenta de servicio*, ponle un nombre (por ejemplo «fisioart-web») y créala. Dentro de la cuenta, *Claves → Agregar clave → JSON*: se descarga un archivo `.json`. Guárdalo en el servidor; **no lo compartas**, es una contraseña.
4. Abre la planilla, pulsa **Compartir** y agrega el correo de la cuenta de servicio (termina en `iam.gserviceaccount.com`) como **Editor**.
5. Copia el **ID** de la planilla: es lo que está entre `/d/` y `/edit` en el enlace.
6. Arranca el servidor con estas variables:

```bash
GOOGLE_SHEET_ID="el-id-de-la-planilla" GOOGLE_SERVICE_ACCOUNT="/ruta/a/la-clave.json" ADMIN_PASSWORD="…" node server.js
```

7. En el panel (`/admin`), el recuadro **Planilla de Google Sheets** dice si está conectada y tiene **Abrir planilla** y **Sincronizar reservas**. Pulsa *Sincronizar* una vez para anotar las reservas que ya existían.

Las horas de la agenda salen de los horarios de los servicios. Para fijarlas (por ejemplo de 9 a 19 como la planilla actual), agrega a `config.json`: `"sheet": { "startHour": 9, "endHour": 19, "columns": 5 }` antes de la primera reserva.

## Avisos al personal

El servidor avisa al personal de cada **reserva nueva**, **cita reprogramada** y **cancelación hecha por el paciente**, por correo, por WhatsApp o por los dos.

Todo se configura con variables de entorno al arrancar el servidor (no van en `config.json` porque son claves):

| Variable | Para qué | Ejemplo |
|---|---|---|
| `SMTP_HOST` | Servidor de correo | `smtp.gmail.com` |
| `SMTP_PORT` | Puerto (465 cifrado; 587 también funciona) | `465` |
| `SMTP_USER` | Usuario del correo | `fisioart.scz@gmail.com` |
| `SMTP_PASS` | Contraseña de aplicación (no la normal) | `abcd efgh ijkl mnop` |
| `MAIL_FROM` | Remitente (opcional, por defecto `SMTP_USER`) | `fisioart.scz@gmail.com` |
| `NOTIFY_EMAIL` | Correo(s) del personal que reciben los avisos, separados por comas | `recepcion@…,fisio@…` |
| `CALLMEBOT_PHONE` | WhatsApp del personal que recibe los avisos | `+59160367777` |
| `CALLMEBOT_APIKEY` | Clave de CallMeBot para ese número | `123456` |

**Correo con Gmail:** activa la verificación en 2 pasos en la cuenta de Google y crea una «contraseña de aplicación» (Cuenta de Google → Seguridad → Contraseñas de aplicaciones). Esa es la que va en `SMTP_PASS`.

**WhatsApp con CallMeBot (gratis):** desde el WhatsApp que recibirá los avisos, agrega el número de CallMeBot que indica su web (callmebot.com, sección WhatsApp) y envíale el mensaje «I allow callmebot to send me messages». Te responde con tu clave (`CALLMEBOT_APIKEY`). Es un servicio de terceros pensado para avisos personales; si algún día necesitas más volumen, se puede cambiar por la API oficial de WhatsApp Business.

Ejemplo de arranque:

```bash
ADMIN_PASSWORD="…" SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_USER=fisioart.scz@gmail.com SMTP_PASS="…" NOTIFY_EMAIL=fisioart.scz@gmail.com CALLMEBOT_PHONE=+59160367777 CALLMEBOT_APIKEY="…" node server.js
```

En la agenda (`/admin`) el recuadro **Avisos de reservas** muestra qué canales están activos y tiene un botón **Enviar aviso de prueba**.

## Recordatorios por WhatsApp

Cada paciente recibe un mensaje de WhatsApp antes de su cita (12 horas antes por defecto), con la **API oficial de Meta** (WhatsApp Cloud API). Al reservar, el paciente ve la casilla «Quiero un recordatorio por WhatsApp», marcada por defecto; si la desmarca, no se le envía nada.

- **Sin molestar de noche:** entre las 22:00 y las 07:00 no se envía nada. Si el recordatorio cae ahí, se manda la noche anterior a las 21:30 o a las 07:00, lo que quede más cerca de las 12 horas.
- **Reservas de último momento:** si alguien reserva con menos de 12 horas de anticipación, no recibe recordatorio (acaba de reservar).
- **Cambios:** si el paciente reprograma, recibe un recordatorio nuevo para la nueva fecha. Las citas canceladas no reciben nada.
- **Ajustes:** panel → *Sitio web* → *Reglas de reserva* → *Recordatorios por WhatsApp* (activar o pausar, horas de anticipación y horas de descanso).
- **Seguimiento:** en la agenda, el recuadro *Recordatorios por WhatsApp* muestra si están activos, la última revisión y errores, y tiene **Enviar prueba**. Cada cita muestra «Recordatorio enviado», «Sin recordatorio» o el error.

### Conectarlo (una sola vez)

1. **Cuenta de Meta:** en [business.facebook.com](https://business.facebook.com) crea (o usa) la cuenta comercial de FisiOart y verifícala. En [developers.facebook.com](https://developers.facebook.com) crea una app de tipo *Business* y agrégale el producto **WhatsApp**.
2. **Número que envía:** en *WhatsApp → API Setup* agrega el número de la clínica que enviará los recordatorios y anota su **Phone number ID**.
3. **Plantilla:** en *WhatsApp Manager → Plantillas de mensajes* crea una plantilla de categoría **Utilidad**, idioma **Español**, llamada `recordatorio_cita`, con este texto (las 6 variables en este orden):

   > Hola {{1}}, te recordamos tu cita en FisiOart: {{2}} el {{3}} a las {{4}} en {{5}}. Si necesitas cambiarla o cancelarla, escríbenos por WhatsApp al {{6}}. ¡Te esperamos!

   Meta la revisa (de minutos a un par de días).
4. **Token permanente:** en *Configuración del negocio → Usuarios del sistema* crea un usuario del sistema (Admin), asígnale la app y la cuenta de WhatsApp, y genera un token con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`.
5. **Pago:** en *WhatsApp Manager → Configuración de pagos* agrega una tarjeta (con compras internacionales habilitadas). Meta cobra por cada recordatorio entregado.
6. **Vercel** (*Settings → Environment Variables*, marcadas como *Sensitive*):
   - `WHATSAPP_TOKEN`: el token del paso 4
   - `WHATSAPP_PHONE_NUMBER_ID`: el identificador del paso 2
   - `CRON_SECRET`: una clave larga inventada (por ejemplo, 40 letras y números al azar)
   - Opcionales: `WHATSAPP_TEMPLATE` (si la plantilla tiene otro nombre), `WHATSAPP_TEMPLATE_LANG` (por defecto `es`), `WHATSAPP_API_VERSION` (por defecto `v25.0`)

   Después, en *Deployments*, vuelve a publicar la última versión (*Redeploy*).
7. **GitHub** (el programador que revisa cada 15 minutos): en el repositorio → *Settings → Secrets and variables → Actions → New repository secret*, crea `CRON_SECRET` con **la misma clave** que pusiste en Vercel. El programador está en `.github/workflows/recordatorios.yml`.
8. En la agenda, usa **Enviar prueba** con tu propio número para comprobarlo.

## Reprogramar citas

Con la sesión iniciada, en «Mi cuenta» cada cita próxima tiene **Cambiar** y **Cancelar**. «Cambiar» abre el calendario de la misma sede y el mismo servicio; la cita conserva su código (por ejemplo FA-4821) y el horario anterior queda libre. En la agenda del personal aparece «Reprogramada (antes …)».

## Publicarlo en Vercel

En Vercel la carpeta `public` se sirve como sitio estático y la API corre en `api/index.js` (ver `vercel.json`). Como Vercel no tiene disco permanente, los datos se guardan en:

- **Upstash Redis**: reservas, cuentas, sesiones, configuración del panel y estado de la planilla.
- **Vercel Blob**: fotos subidas desde el panel.

Mientras no haya base de datos conectada, la API responde «no disponible» y el sitio se muestra en **modo demostración** (todo queda en el navegador de cada visitante).

### Activarlo (una vez)
1. En el proyecto de Vercel → **Storage → Create Database → Upstash for Redis** (plan gratis) → **Connect** al proyecto. Esto agrega solo `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
2. **Storage → Create → Blob** → **Connect** al proyecto. Esto agrega `BLOB_STORE_ID` (o `BLOB_READ_WRITE_TOKEN` en cuentas antiguas). El almacén debe ser **público**.
3. **Settings → Environment Variables** → agrega `ADMIN_PASSWORD` con una contraseña larga para el panel.
4. **Deployments → ⋯ → Redeploy** para que tome las variables.

Las variables opcionales (correo, WhatsApp, Google Sheets) son las mismas que en Railway; en Vercel `GOOGLE_SERVICE_ACCOUNT` lleva el **contenido** del archivo .json.

## Publicarlo en internet (Railway)

El sitio es un solo programa de Node (`npm start`) que guarda todo lo que cambia (reservas, cuentas, sesiones, configuración editada en el panel y fotos subidas) en la carpeta `DATA_DIR`. En Railway esa carpeta es un **volumen** (disco permanente), así que nada se pierde al actualizar el sitio.

### 1. Crear el proyecto
1. Entra a <https://railway.com> con tu cuenta de GitHub y elige el plan **Hobby** (pide tarjeta).
2. **New Project → Deploy from GitHub repo** → elige el repositorio `fisioart-web`. Railway detecta Node y usa `railway.json` (arranque con `node server.js` y control de salud en `/healthz`).

### 2. Agregar el disco permanente
3. En el servicio: clic derecho o menú → **Attach Volume** (o *Add Volume*), con ruta de montaje **`/data`**.

### 3. Variables (pestaña *Variables* del servicio)
4. Obligatorias:
   - `DATA_DIR` = `/data`
   - `ADMIN_PASSWORD` = una contraseña larga para el panel (no la compartas por chat ni por correo)
5. Opcionales (se pueden agregar después; ver las secciones de avisos y de Google Sheets):
   - Correo: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `NOTIFY_EMAIL`
   - WhatsApp: `CALLMEBOT_PHONE`, `CALLMEBOT_APIKEY`
   - Planilla: `GOOGLE_SHEET_ID` y `GOOGLE_SERVICE_ACCOUNT` (pega el **contenido** completo del archivo .json de la cuenta de servicio)

`PORT` lo pone Railway solo; no lo agregues.

### 4. Dirección pública
6. En *Settings → Networking* pulsa **Generate Domain**: te da una dirección como `fisioart-web-production.up.railway.app`. Ábrela y prueba una reserva y el panel en `/admin`.

### 5. Tu dominio
7. Compra el dominio (por ejemplo `fisioart.com.bo` en NIC Bolivia, o un `.com` en Cloudflare o Namecheap).
8. En Railway, *Settings → Networking → Custom Domain*, escribe el dominio. Railway te muestra un registro **CNAME** (y a veces un TXT de verificación): cópialo en el panel de DNS de donde compraste el dominio. En unos minutos u horas el sitio abre con HTTPS en tu dominio.

### Actualizar el sitio
Cada cambio que se sube al repositorio de GitHub se publica solo. Los datos del volumen `/data` no se tocan.

### Copias de seguridad
Todo está en el volumen `/data`: `bookings.json`, `users.json`, `config.json`, `uploads/` y `config-backups/`. Railway permite hacer copias del volumen (*Backups*); actívalas.

## Archivos

```
server.js              servidor web y API de reservas
notify.js              envío de avisos por correo (SMTP) y WhatsApp (CallMeBot)
sheets.js              agenda en Google Sheets (una pestaña por sede)
reminders.js           recordatorios de cita por WhatsApp (API oficial de Meta)
.github/workflows/     programador que revisa los recordatorios cada 15 minutos
storage.js             dónde se guardan los datos: archivos (DATA_DIR) o Redis + Vercel Blob
api/index.js           entrada de la API en Vercel
vercel.json            configuración de Vercel
config.json            configuración inicial (la que se edita en el panel vive en DATA_DIR/config.json)
package.json           arranque con npm start
railway.json           configuración para Railway
build-demo.js          actualiza public/demo-config.js a partir de config.json
public/index.html      sitio web
public/styles.css      estilos (modo claro y oscuro)
public/app.js          flujo de reserva y textos
public/demo-config.js  copia de config.json para la vista de demostración
public/admin.html      panel: agenda del personal y editor del sitio
public/admin-editor.js editor del sitio (pestaña «Sitio web»)
public/texts.js        textos predeterminados del sitio
public/theme.js        paletas de colores y orden de secciones (panel → Diseño)
public/uploads/        fotos subidas desde el panel
public/assets/         logo y fotos (optimizadas, WebP + JPEG)
```
