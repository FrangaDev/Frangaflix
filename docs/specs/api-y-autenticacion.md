# API y autenticación

Contrato actual, verificado en `functions/api/_middleware.js`, `server/account.js` y `server/cast.js`.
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

La prueba `tests/api-auth-contract.test.mjs` recorre el middleware y los handlers con una base de
sesiones real en memoria: cubre login sin cookie, rutas protegidas, prefijo heredado, sesión,
preparación y medios Cast sin cookie y preflight. Las pruebas de cuenta y Cast cubren el detalle
de credenciales, límites, firma, revocación, HLS, subtítulos y rangos.

## Huecos conocidos

No hay todavía un router Hono; esa migración es FGX-004. Las pruebas en Node no demuestran límites
de CPU, configuración de producción ni compatibilidad de un televisor físico. Los adaptadores anteriores fueron retirados en FGX-001; la prueba de Subtitle Cat usa el
adaptador de Cloudflare y no una ruta sin middleware de otra plataforma.
