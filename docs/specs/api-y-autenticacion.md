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

Para Barbarian, `/api/frame/stream` y su alias conservan la misma autenticación y
respuesta. Pages inicia extracción con destinos fijos si la API falla o demora 800 ms. Sólo se
reciben ID/tipo/episodio, nunca un destino de extracción arbitrario; los enlaces de video se
firman para la sesión con el contrato existente. No cambia autorización de Cast ni D1.

`GET /api/frame/stream` puede agregar `frameUrl` a una fuente directa conocida. La URL
apunta a `/api/frame/media` del mismo origen y se omite cuando el ajuste global desactiva el
respaldo por FrameXTV. El servidor la genera únicamente para destinos observados con host y ruta
permitidos. Las referencias nuevas de una lista siguen el esquema del proxy existente.

## Movy

Movy usa la ruta existente `/api/frame/stream?provider=movy`, protegida por el mismo middleware.
Acepta el identificador TMDB, tipo, episodio y nombre/año opcionales; consulta directamente
rutas fijas del proveedor, sin descargar HTML ni aceptar URLs de extracción del cliente. Las fuentes
reciben el pase firmado existente. Algunos CDNs HLS también ofrecen `frameUrl` como respaldo
de reproducción. Los parámetros inválidos de
episodios devuelven 400. Ver [fuentes](fuentes.md#movy) para límites y disponibilidad.
Los fallos controlados devuelven 502 con code y upstreamStatus: distinguen inicio rechazado,
respuesta inicial inválida, fallo de servidores y ausencia de fuentes. Nunca exponen excepciones,
URLs ni respuestas originales. El cliente conserva únicamente códigos conocidos y HTTP válido.

## Transporte del extractor del navegador

Si Pages no puede consultar fuentes, el extractor del navegador conserva el transporte firmado
para HLS conocidos de Movy y Barbarian mediante POST /api/frame/attach. Acepta únicamente
`{provider,sources:[{url}]}`, hasta 32 entradas y 64 KiB; método/tipo inválido da 405/415,
origen o cookie ausente da 403 (con cuentas activas Hono verifica primero sesión real: 401),
JSON/estructura/proveedor inválido da 400 y tamaño excedido da 413.

Movy acepta URLs directas; Barbarian debe estar envuelto en el proxy fijo de FrameXTV.
En ambos casos el destino debe apuntar por HTTPS/443 a
moon.zenoak.top, sun.paleoak.top o e2e.majorplay.net y terminar en .m3u8, sin credenciales ni
fragmento. El servidor fija Referer/Origin por proveedor, ignorando los del cliente. Nunca
consulta el destino durante la firma. Devuelve pases de la sesión sólo para las entradas
admitidas; el navegador conserva todas las demás con sus transportes anteriores. No admite
hosts arbitrarios ni amplía el alcance del pase multimedia existente.

Cada lote de respaldo agrega una solicitud autenticada, no solicitudes por segmento ni cambios
D1. Un host nuevo conserva el respaldo previo hasta incorporarse explícitamente a la lista.

## Administración web (FGX-134)

Tu cuenta → Abrir administración presenta una ventana con Actividad, Usuarios, Dispositivos y límites y Configuración. Solo los administradores pueden leer y modificar /api/account/admin/control. Los dispositivos se identifican por sesión con un identificador aleatorio, navegador y sistema aproximados. Se puede revocar una sesión u otras sesiones de la cuenta conservando la actual. El ranking agrega reproducciones de los últimos 30 días por película o serie.

La migración 0012 almacena dispositivos, límites y reproducciones activas. Cero indica sin límite. Se comprueba el acceso al consultar fuentes y al informar reproducción. Cada reproductor web renueva su lugar al enviar actividad, lo libera en pausa o al cerrar y vence tras 75 segundos sin actualización. Las mediciones del cliente permiten estimar GB del mes calendario en UTC−3. No constituyen contabilidad exacta de tráfico. La aplicación de los límites en una reproducción en curso depende de los avisos del reproductor, normalmente cada 30 segundos.

### Panel de actividad web (FGX-137)

Aplicar la migración 0013 antes de desplegar. Solo administración recibe títulos activos y hasta 60 acciones recientes con administrador, operación, destino y fecha. El registro se inicia al activar esta versión y no contiene claves, manifiestos ni cuerpos de solicitud. El registro se escribe después de la operación. No es un registro transaccional de seguridad.

Las pestañas visibles actualizan la presencia cada minuto. Se muestran conexiones de los últimos 90 segundos y reproductores activos durante 75 segundos. Los títulos provienen del reproductor web y se quitan al pausar o cerrar la sesión. Los reproductores vencidos se omiten y se purgan al iniciar otra reproducción. El panel consulta cada 30 segundos con reproducción activa y cada 60 sin ella. Los gráficos agrupan segundos, bytes estimados y fallos por día argentino, semana desde el lunes o mes calendario. El consumo por cuenta es estimado.

### Recursos web (FGX-139)

La consulta periódica visible usa un ciclo de 60 segundos y combina biblioteca y presencia si no hubo una sincronización reciente. El panel de administración usa una respuesta agregada y muestra avisos desde el 80 % de la cuota mensual estimada por cuenta. La vista de dispositivos solo solicita usuarios y sesiones. El catálogo público se reutiliza tres minutos en memoria, y hasta 16 fichas de películas por IMDb durante cinco minutos. No se cachean enlaces de reproducción ni permisos.

## FGX-140

El resumen de administración incluye tiempos de consulta, volumen estimado por proveedor, hasta 60 filas diarias de errores por cuenta y proveedor de los últimos 30 días y los permisos concedidos por el administrador actual en este entorno. Se destacan proveedores desde tres fallos y cuentas con varias reproducciones activas.

## Tendencias semanales (FGX-142)

GET `/api/account/trends` exige sesión y devuelve únicamente `items` con tipo e identificador de hasta 60 títulos reproducidos por al menos tres cuentas distintas en los últimos siete días. Las temporadas y episodios cuentan para la misma serie. Se ordena por cuentas distintas sin publicar recuentos ni datos de sesiones. La respuesta HTTP es privada sin almacenamiento. El agregado se reutiliza en memoria hasta 15 minutos por conexión D1 y en la portada por cuenta.

## FGX-144 · Actividad y consumo

En Administración, Actividad permite alternar tiempo, GB estimados y errores en 14 días, 8 semanas o 3 meses calendario. Los cortes de día siguen la hora argentina. La tasa de errores por hora usa los últimos 30 días y requiere una hora de reproducción por proveedor.

La alerta por cuenta requiere al menos 1 GB hoy, el doble de la media diaria activa de los siete días anteriores y tres días con bytes positivos en ese período. Es informativa y se suma a los avisos del 80 % de cuota. Se computa en la misma consulta de cuentas.

La carga proyectada para siete días repite los siete días completos anteriores si hubo tres con reproducción. Los reportes se estiman a uno cada 30 segundos y se calcula un escenario de video de TorBox servido desde Pages en bloques de 2 MiB. El tráfico estimado de todas las fuentes no equivale al tráfico facturado. La métrica de reproducción proviene de la base compartida por los despliegues.

Con USAGE_CLEANUP activo, al entrar un administrador se purgan reproductores vencidos y hasta 500 filas de playback_usage de más de 180 días. Se limita a una ejecución diaria por instancia de base en memoria. Una instancia nueva puede realizar otro lote. No se purgan historial, biblioteca, auditoría ni sesiones válidas. Las vistas previas llevan la limpieza desactivada.

## Anuncios de administración

Cada cuenta ve el anuncio en una ventana centrada cuando la página está visible y no hay otros diálogos abiertos. Entendido, el botón de cierre y Escape guardan la revisión leída en ese navegador. Al retirar el mensaje o salir de la cuenta se cierra sin marcarlo leído. La instalación queda a cargo del navegador.

## Actividad administrativa (FGX-194)

Solo los administradores pueden consultar el historial de otra cuenta mediante GET /api/account/admin/control?viewings=ID. Devuelve 25 sesiones por página, ordenadas por inicio descendente, con cursor before y búsqueda opcional q por título. La vista agrupa las horas en Argentina. El dispositivo y el proveedor corresponden a la actividad en vivo y no se atribuyen a sesiones históricas.

### FGX-195

El límite mensual global de LatinoBrid y AIOStreams suma los bytes estimados de todas las cuentas en el mes de Argentina. Cero desactiva el límite. El panel muestra proyección y avisos al 80, 90 y 100 %. El administrador puede bloquear proveedores y detener una reproducción al siguiente informe. La migración 0014 asocia informes nuevos a sesión, usuario y proveedor. El resumen personal muestra días, títulos, géneros y consumo con los registros disponibles.

### FGX-196

Actividad permite comparar los últimos 30 días calendario con el total ingresado de TorBox sin enviarlo al servidor. Cada contador de transferencia se acumula por separado. El resumen personal consulta D1 en un lote.

### FGX-197

GET y PUT /api/account/lists requieren sesión. Solo el propietario edita y elimina con revisión vigente. Hasta 20 listas por propietario y 10 destinatarios por lista. El servidor devuelve únicamente los metadatos admitidos y oculta los demás destinatarios a lectores. Migración 0015.
