# API y autenticación

Contrato actual, verificado en `src/server/index.js`, `src/server/routes/account.js` y `src/server/routes/cast.js`.
Los futuros routers conservan métodos, códigos, formatos y encabezados; un traslado no cambia la API.

| Ruta                                         | Métodos    | Autorización                                                        |
| -------------------------------------------- | ---------- | ------------------------------------------------------------------- |
| `/api/account/login`                         | POST       | Sin sesión previa; credenciales y límites de intentos en el handler |
| `/api/account/logout`                        | POST       | El handler revoca la sesión si existe y borra la cookie             |
| `/api/account/session`                       | GET        | Cookie válida; no es la ruta de login                               |
| `/api/account/library`                       | GET, PATCH | Cookie válida; datos aislados por usuario                           |
| `/api/account/password`                      | POST       | Cookie y contraseña actual; origen propio obligatorio               |
| `/api/account/admin/users`                   | GET, POST  | Cookie y verificación de administrador en el servidor               |
| `/api/frame/*`, incluida `/api/frame/api/*`  | GET        | Cookie en el middleware si `ACCOUNTS_ENABLED=true`                  |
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
