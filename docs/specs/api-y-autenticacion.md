# API y autenticación

Contrato actual, verificado en `src/server/index.js`, `src/server/routes/account.js` y `src/server/routes/cast.js`.
Los futuros routers conservan métodos, códigos, formatos y encabezados; un traslado no cambia la API.

| Ruta                                                  | Métodos    | Autorización                                                             |
| ----------------------------------------------------- | ---------- | ------------------------------------------------------------------------ |
| `/api/account/login`                                  | POST       | Sin sesión previa; credenciales y límites de intentos en el handler      |
| `/api/account/logout`                                 | POST       | El handler revoca la sesión si existe y borra la cookie                  |
| `/api/account/session`                                | GET        | Cookie válida; devuelve `user` y `settings.frameProxy`                   |
| `/api/account/library`                                | GET, PATCH | Cookie válida; datos aislados por usuario                                |
| `/api/account/password`                               | POST       | Cookie y contraseña actual; origen propio obligatorio                    |
| `/api/account/admin/users`                            | GET, POST  | Cookie y verificación de administrador en el servidor                    |
| `/api/account/admin/settings`                         | GET, PUT   | Cookie, administrador y, en PUT, origen propio y `{frameProxy}`          |
| `/api/frame/*`, incluida `/api/frame/api/*`           | GET        | Cookie en el middleware si `ACCOUNTS_ENABLED=true`                       |
| `/api/frame/attach` (y alias `/api/frame/api/attach`) | POST       | Cookie verificada en Hono, origen propio obligatorio y lote JSON acotado |
| `/api/frame/direct`                                   | GET        | Cookie y pase firmado con esa misma sesión; 403 si no coincide           |
| `/api/opensubtitles/*`, `/api/subtitlecat/*`          | GET        | Cookie en el middleware si `ACCOUNTS_ENABLED=true`                       |
| `/api/cast/prepare`                                   | POST       | Cookie verificada por el handler y control de origen                     |
| `/api/cast/media`, `/api/cast/subtitle`               | GET, HEAD  | Pase firmado vigente; no cookie del receptor                             |
| `/api/cast/media`, `/api/cast/subtitle`               | OPTIONS    | Preflight público: 204 y encabezados CORS                                |

`/api/frame/discovery` y su alias heredado `/api/frame/api/discovery` pertenecen a la misma
familia protegida. Solo GET, origen propio y plataforma en lista blanca; ver
[catálogo y búsqueda](catalogo-y-busqueda.md).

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
vencimiento de 6 horas. Las referencias concurrentes con el mismo origen y encabezados
comparten la firma pendiente dentro de esa petición; los ámbitos distintos no comparten pase. `u` debe ser HTTPS, sin credenciales, con un dominio público (sin IP
literales ni `localhost`) y del origen del pase. No se siguen redirecciones (502); se valida
`Range`; las listas HLS se reescriben firmando cada referencia hija y las que apuntan al proxy de
FrameXTV vuelven a `/api/frame/media`. Un pase inválido, vencido, ajeno o para otro origen
devuelve 403 sin contactar al destino.

Los pases de Nuve+ tienen una excepción explícita: además del origen incluyen el
SHA-256 de la URL exacta y autorizan hasta tres redirecciones de esa petición. Cambiar
la ruta o query inicial da 403 antes de acceder a la red. Cada destino de la cadena
debe ser HTTPS/443, sin credenciales, IP literal ni dominio local. La cookie no se
envía al proveedor y se conservan Range y los encabezados del pase. Las listas HLS
se resuelven contra el destino final y cada referencia recibe un pase exacto. Los
pases habituales conservan su comportamiento anterior y no siguen redirecciones.

Nuve+ pide rangos con `Accept-Encoding: identity`. Sin compresión, comprueba la
longitud declarada contra Content-Range y lee el primer bloque antes de responder.
Los cuerpos con longitud conocida de hasta 64 KiB se devuelven como bytes con
longitud verificada; una respuesta vacía, truncada o incompatible devuelve 502.
Los mayores se transmiten por demanda, conservan cancelación del origen y usan
FixedLengthStream en Workers cuando se conoce la longitud. Un corte posterior al
inicio falla el stream. Nunca se acumula el archivo entero. El plazo de 50 s cubre
conexión y primer bloque, sin cortar por duración total una descarga iniciada.
Si el proveedor responde comprimido se conserva el passthrough con Content-Encoding.
Las listas HLS reescritas no conservan longitud ni codificación del cuerpo original.
La respuesta binaria de Nuve+ agrega la marca fija `X-Frangaflix-Media:
nuve-bytes-v1` y, si se leyó sin compresión, `X-Frangaflix-Bytes-Read`: para cuerpos
pequeños es la longitud completa comprobada, para streaming es el primer bloque.
Son metadatos propios y no contienen destinos, credenciales ni bytes del video.

`/api/frame/direct?t=…&u=…&inspect=format` es una inspección manual con cookie y pase
exacto de Nuve+. Sin Range usa 0–65535. Si se especifica, sólo acepta un prefijo
cerrado que empiece en cero y termine como máximo en 65535; la lectura se limita
al tamaño pedido incluso si el proveedor ignora el rango. Devuelve
JSON con estado HTTP del proveedor, MIME conocido, formato/códecs observados,
longitud y rango numéricos. Nunca devuelve el prefijo, destinos, credenciales ni
errores externos. Una opción desconocida o un pase por origen devuelve 400 antes
de acceder a la red. La inspección no participa de la reproducción normal.
El laboratorio compara el rango 0–4095 en navegador y Function. El informe
FGX-078.3 incluye presencia de cuerpo y, cuando recibe la marca propia conocida,
cantidad de bytes confirmados por esa misma respuesta binaria. La consulta JSON
se conserva como una medición independiente, no como prueba de entrega del binario.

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

## Movy

Movy usa la ruta existente `/api/frame/stream?provider=movy`, protegida por el mismo middleware.
Acepta el identificador TMDB, tipo, episodio y nombre/año opcionales; consulta directamente
rutas fijas del proveedor, sin descargar HTML ni aceptar URLs de extracción del cliente. Las fuentes
reciben el pase firmado existente y no necesitan FrameXTV. Los parámetros inválidos de
episodios devuelven 400. Ver [fuentes](fuentes.md#movy) para límites y disponibilidad.
Los fallos controlados devuelven 502 con code y upstreamStatus: distinguen inicio rechazado,
respuesta inicial inválida, fallo de servidores y ausencia de fuentes. Nunca exponen excepciones,
URLs ni respuestas originales. El cliente conserva únicamente códigos conocidos y HTTP válido.

## Nuve+

Nuve+ conserva `/api/frame/stream?provider=nuve` y el alias heredado, la cookie
del middleware y los controles de origen/método de Frame. Acepta los parámetros
habituales y `imdb=tt…` opcional sólo para Nuve+. Rechaza parámetros duplicados,
destinos externos y episodios ausentes o inválidos con 400 antes de llamar al addon.

El único destino de metadatos es el origen/ruta de `NUVE_MANIFEST_URL`, establecido
por el administrador del servidor. Se sustituye únicamente el último componente
`manifest.json` por `stream/{tipo}/{id}.json`, conservando la configuración y su
query. Admite enlaces HTTPS o `stremio://` convertidos a HTTPS/443, sin credenciales
HTTP, fragmento, IP literal ni dominio local. No sigue redirecciones.

Devuelve 503 si falta o es inválida la configuración, 422 ante identidad necesaria,
tipo/ID no admitido, ausencia de fuentes o transporte incompatible, y 502 por fallo
del addon. Los errores incluyen exclusivamente códigos `NUVE_*` y mensajes propios,
sin cuerpos de terceros, URL privada ni tokens. Las fuentes normalizadas reciben
el pase de sesión existente. No se amplía `/api/frame/attach` a orígenes arbitrarios.
Los límites de lectura y formatos admitidos están en [fuentes](fuentes.md#nuve).

## Transporte del extractor del navegador

Si Pages no puede consultar fuentes, el extractor del navegador conserva el transporte firmado
para HLS conocidos de Movy/Miner/Valkyrie/Barbarian mediante POST /api/frame/attach. Acepta únicamente
`{provider,sources:[{url}]}`, hasta 32 entradas y 64 KiB; método/tipo inválido da 405/415,
origen o cookie ausente da 403 (con cuentas activas Hono verifica primero sesión real: 401),
JSON/estructura/proveedor inválido da 400 y tamaño excedido da 413.

Movy acepta URLs directas; los otros proveedores deben estar envueltos en el proxy fijo de FrameXTV.
En ambos casos el destino debe apuntar por HTTPS/443 a
moon.zenoak.top, sun.paleoak.top o e2e.majorplay.net y terminar en .m3u8, sin credenciales ni
fragmento. El servidor fija Referer/Origin por proveedor, ignorando los del cliente. Nunca
consulta el destino durante la firma. Devuelve pases de la sesión sólo para las entradas
admitidas; el navegador conserva todas las demás con sus transportes anteriores. No admite
hosts arbitrarios ni amplía el alcance del pase multimedia existente.

Cada lote de respaldo agrega una solicitud autenticada, no solicitudes por segmento ni cambios
D1. Un host nuevo conserva el respaldo previo hasta incorporarse explícitamente a la lista.
