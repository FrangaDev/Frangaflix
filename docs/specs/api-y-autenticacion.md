# API y autenticación

Contrato actual, verificado en `src/server/index.js`, `src/server/routes/account.js` y `src/server/routes/cast.js`.
Los futuros routers conservan métodos, códigos, formatos y encabezados; un traslado no cambia la API.

| Ruta                                         | Métodos    | Autorización                                                        |
| -------------------------------------------- | ---------- | ------------------------------------------------------------------- |
| `/api/account/login`                         | POST       | Sin sesión previa; credenciales y límites de intentos en el handler |
| `/api/account/logout`                        | POST       | El handler revoca la sesión si existe y borra la cookie             |
| `/api/account/session`                       | GET        | Cookie válida; devuelve `user` y `settings.frameProxy`              |
| `/api/account/library`                       | GET, PATCH | Cookie válida; datos aislados por usuario                           |
| `/api/account/password`                      | POST       | Cookie y contraseña actual; origen propio obligatorio               |
| `/api/account/admin/users`                   | GET, POST  | Cookie y verificación de administrador en el servidor               |
| `/api/account/admin/settings`                | GET, PUT   | Cookie, administrador y, en PUT, origen propio y `{frameProxy}`     |
| `/api/frame/*`, incluida `/api/frame/api/*`  | GET        | Cookie en el middleware si `ACCOUNTS_ENABLED=true`                  |
| `/api/frame/direct`                          | GET        | Cookie y pase firmado con esa misma sesión; 403 si no coincide      |
| `/api/opensubtitles/*`, `/api/subtitlecat/*` | GET        | Cookie en el middleware si `ACCOUNTS_ENABLED=true`                  |
| `/api/cast/prepare`                          | POST       | Cookie verificada por el handler y control de origen                |
| `/api/cast/media`, `/api/cast/subtitle`      | GET, HEAD  | Pase firmado vigente; no cookie del receptor                        |
| `/api/cast/media`, `/api/cast/subtitle`      | OPTIONS    | Preflight público: 204 y encabezados CORS                           |

Los handlers conservan sus chequeos de origen y método: no se eliminan al incorporar Hono.
La verificación de cookies no se aplica globalmente a `/api/*`: bloquearía login y Cast.

Cast conserva CORS, Range/Content-Range, la resolución de listas HLS y sus referencias, los
pases revocables al cerrar sesión y los códigos de error actuales. Ver
[detalle de Cast](../cloudflare-cast.md). No se guardan pases en logs ni diagnósticos.

La prueba `tests/server/api-auth-contract.test.js` recorre el router Hono y los handlers con una base de
sesiones real en memoria: cubre login sin cookie, rutas protegidas, prefijo heredado, sesión,
preparación y medios Cast sin cookie y preflight. Las pruebas de cuenta y Cast cubren el detalle
de credenciales, límites, firma, revocación, HLS, subtítulos y rangos.

## Administradores y ajustes globales

`ADMIN_USERNAME` admite uno o varios nombres separados por coma; hoy `fran,frangallardo,franlopez`.
Solo el servidor decide quién administra. `PUT /api/account/admin/settings` acepta exactamente
`{"frameProxy": boolean}`: 400 con otro cuerpo, 403 sin permiso u origen ajeno, 405 con otro
método. El valor se guarda en `app_settings` (migración `0003`) junto con quién lo cambió y cuándo.
El servidor lo cachea 30 segundos por isolate; sin la migración usa el valor activado.

Con FrameXTV desactivado, `/api/frame/media` responde 503 `FRAME_PROXY_DISABLED` sin contactarlo.
El catálogo, la búsqueda y `/api/frame/stream` siguen consultando a FrameXTV desde el servidor.
Cast conserva su transporte propio y no lo afecta el interruptor.

## Pase de video firmado

`/api/frame/direct?t=…&u=…` sirve el recurso `u` del servidor del video, sin FrameXTV. El pase
`t` es un HMAC-SHA256 cuya clave es el token de la cookie de sesión: no se guarda ni sirve en otra
sesión. Cubre un origen (no una ruta), el `Referer` y el `Origin` que pide el servidor y un
vencimiento de 6 horas. `u` debe ser HTTPS, sin credenciales, con un dominio público (sin IP
literales ni `localhost`) y del origen del pase. No se siguen redirecciones (502); se valida
`Range`; las listas HLS se reescriben firmando cada referencia hija y las que apuntan al proxy de
FrameXTV vuelven a `/api/frame/media`. Un pase inválido, vencido, ajeno o para otro origen
devuelve 403 sin contactar al destino.

## Huecos conocidos

Las pruebas en Node no demuestran límites de CPU, configuración de producción ni compatibilidad
de un televisor físico. La entrada única de Pages también se comprueba con Wrangler local, pero
eso no sustituye una preview remota ni una prueba física de Cast.

## Router vigente

`src/server/index.js` crea Hono 4.13.13 y delega en los handlers actuales con `c.req.raw` y `c.env`.
`functions/api/[[path]].js` usa `handle(app)` de hono/cloudflare-pages. No quedan adaptadores por API
ni un segundo middleware de Pages: la autorización de proveedores ocurre una sola vez en Hono.
Se conservan los prefijos normales y heredados de Frame, métodos y respuestas de cada handler,
los cuerpos en streaming, CORS, Range y Content-Range. Cast no pasa por la cookie de proveedores.
HEAD conserva el método original que recibe el handler y devuelve encabezados sin cuerpo.

El middleware solo se activa con el texto exacto `ACCOUNTS_ENABLED=true`, manteniendo 401
`Iniciá sesión para continuar.` y 503 `No se pudo verificar tu cuenta.` con private/no-store.
Login y la autorización firmada de Cast se verifican en sus handlers. No se agregan lecturas de D1
ni solicitudes por segmento respecto de la implementación anterior.

Las rutas desconocidas fuera de las familias existentes devuelven 404 `{error: "No encontrado"}`
y no-store. Dentro de una familia se conserva la respuesta del handler. Un fallo inesperado del
router devuelve 500 `{error: "No se pudo procesar la solicitud."}` sin detalles internos ni logs
con URLs temporales o credenciales. Los formatos de error heredados no se unifican en esta tarea.

Para Miner/Valkyrie/Barbarian, `/api/frame/stream` y su alias conservan la misma autenticación y
respuesta. Pages inicia extracción con destinos fijos si la API falla o demora 800 ms. Sólo se
reciben ID/tipo/episodio, nunca un destino de extracción arbitrario; los enlaces de video se
firman para la sesión con el contrato existente. No cambia autorización de Cast ni D1.
