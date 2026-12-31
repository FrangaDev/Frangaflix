# Fuentes y prioridad de idioma

`src/client/features/player/sources.js` normaliza los enlaces y ordena las fuentes: primero inglés, después idioma sin
identificar y luego otros idiomas, usando calidad como segundo criterio. En general no descarga
ni comprueba un video antes de probarlo en el reproductor. La disponibilidad depende de terceros.

El navegador conserva únicamente métricas agregadas locales de los proveedores que sí entregaron
fuentes: demora de consulta, cantidad de fuentes y cantidad de muestras. No incluye URLs, tokens
ni cookies. En Automático esa demora aporta una preferencia pequeña para el siguiente intento,
pero los éxitos, fallos recientes y el orden de respaldo conservan más peso: nunca se descarta un
proveedor ni se premia una respuesta rápida que no entregó fuentes.

El catálogo conserva los proveedores con extracción propia cuando FrameXTV los omite o reporta
fallas. Aparecen como «Sin comprobar» hasta consultarlos. Un servidor que FrameXTV reporta con
fallas y que depende de su API se puede elegir manualmente. En Automático se prueba después de
los demás candidatos. Bowler sigue siendo manual.

`src/shared/frame-providers.js` define el catálogo de respaldo y los proveedores retirados.
Pages y el cliente filtran los retirados por ID o nombre histórico aunque FrameXTV los anuncie
como disponibles. Las consultas por ID retirado
devuelven 404. Al reanudar con un proveedor fuera del catálogo, el reproductor elige Automático
y conserva la posición y los ajustes guardados.

Servidores y Ajustes de fuentes comparten el orden de presentación. Después de Automático
aparecen Royal Champion I, Addon Latam, Movy y Nuve+ cuando están disponibles en el catálogo
de la cuenta. Les siguen Giant XI, Super Barbarian XVI, Bowler XVIII, Dragon Rider I, Super
PEKKA XVII, Barbarian I y Goblin III si están presentes. Los demás conservan el orden del
catálogo. La selección automática sigue usando sus propias prioridades.

La calidad declarada reconoce alturas (`1080p`, `1440p`), dimensiones (`3840x1600`) y
etiquetas comerciales (`2K`/`QHD`, `4K`/`UHD`). Para ordenar, 2K/QHD equivale a 1440 y
4K/UHD a 2160; es una estimación a partir de la etiqueta, no una medición del video. Los campos
se interpretan en orden: calidad, resolución, nombre y servidor. Una calidad explícita de 1080p
no se convierte en 4K porque el nombre del servidor anuncie 4K. La resolución efectiva se consulta
en el manifiesto HLS y las dimensiones del video.

Dentro de cada grupo de idioma, primero van las fuentes que se pueden ver directo (`skipProxy`
o servidores que FrameXTV también reproduce directo: `cheaptruckrepairs.cc`,
`solarpanelcleaning.cc`) y después la calidad. El idioma sigue siendo el primer criterio.

## Transporte multimedia

Cada fuente conserva su `url` canónica, que es `/api/frame/media` cuando el proveedor la entrega
envuelta en `https://api.framextv.tech/api/proxy`. Además arma `transports`:

- `direct`: la URL del servidor del video, sacada del parámetro `url` del proxy o de `directUrl`.
- `signed`: `signedUrl`, solo si apunta a `/api/frame/direct` del mismo origen.
- `frame`: la `url` canónica, solo si FrameXTV está activado.

Pages también puede devolver `frameUrl` para una fuente directa cuyo host y ruta de medios se
conocen. Ese transporte permite reescribir las referencias de la lista HLS al mismo origen,
incluidos los enlaces absolutos a FrameXTV. Royal Champion I ensaya primero esa conexión cuando
está habilitada. Las fuentes conservan su URL original y las capas directa y firmada disponibles.
Otros proveedores pueden usar `frameUrl` como respaldo. El interruptor global rige ambas formas de
la capa `frame`.

Para fuentes envueltas, con pase propio válido, se prueba primero `signed`: evita exigir acceso
externo/CORS al navegador y conserva los encabezados del proveedor. Quedan `direct` y `frame`
como respaldos; `skipProxy` y los hosts directos conocidos conservan directa primero. Sin pase
válido no se agrega esa capa. Desactivar FrameXTV sólo quita `frame`. No se comprueba ni descarta
ninguna fuente antes de reproducir.

Cuando una conexión entrega reproducción real, se prueba primero para otras fuentes del mismo
proveedor y origen durante esa reproducción. Se conservan todas las capas como alternativas; la
preferencia sólo vive en memoria y se borra al iniciar otra reproducción. Una cabecera o una
lista descargada no alcanza para aprender esa preferencia.

La recuperación de Barbarian puede ejecutarse en Pages usando protocolos de
`src/shared/provider-extractors.js`. No acepta una URL del cliente: sólo ID, tipo, episodio y un
proveedor conocido. Sus respuestas reciben las mismas capas directa/firmada/FrameXTV que la API.
Las consultas salientes de extracción tienen lista fija de orígenes/rutas, no siguen redirecciones,
limitan sus cuerpos a 2 MB y se cancelan con la petición. La extracción completa tiene techo de 18 s.
No se agregan pedidos de Function ni consultas D1 por segmento de video.

La reproducción habitual consulta también el extractor del navegador
para el proveedor elegido aunque Pages ya haya encontrado fuentes. La lista inicial permite
empezar a reproducir sin esperar esa segunda consulta; las fuentes nuevas se agregan después,
con firma cuando el destino es elegible. La opción «Máxima calidad» puede pasar a una fuente
añadida de mayor resolución declarada; en otros perfiles el usuario puede elegirla en el selector.
La búsqueda se cancela al cambiar de título o proveedor. Una etiqueta 4K no garantiza que el
video tenga esa resolución ni que reproduzca.

`/api/frame/stream` agrega `directUrl`, `signedUrl` (con sesión) y `transport.frameProxy` a cada
respuesta. La sesión también informa `settings.frameProxy`. El navegador nunca contacta dominios
de FrameXTV. No hay sondeos previos que descarten fuentes: cambiar de capa es el respaldo ante un
fallo real de reproducción.

Cast autoriza también ese proxy y mantiene un puente firmado como alternativa; las descargas
resuelven variantes y segmentos a través del mismo transporte. Un enlace extraído no garantiza
que el servidor entregue el video: puede responder 403, 404 o límites temporales.

## Movy

Movy usa el reproductor propio, sin embed. Consulta los 18 servidores publicados mediante
`api.wecollege.net` usando el ID TMDB, sin depender de descargar el HTML de `www.movy.sx`.
Nombre y año son pistas opcionales; el laboratorio puede consultar sólo por ID.
El descifrador mvm1 reúne la lista de Movy independientemente de FrameXTV. Las series conservan
temporada y episodio, sin sustituir otro título. Movy encabeza el orden base de consultas automáticas.

La consulta de clave temporal permite un único reintento ante HTTP 429, compartiendo la
misma regla con el extractor de Barbarian. Respeta `Retry-After` en segundos o fecha
HTTP cuando exige hasta cinco segundos; sin cabecera espera un segundo. Una espera mayor
o inválida conserva el rechazo sin reintentar anticipadamente. Cancelar interrumpe la espera.
No se reintentan otros rechazos mediante esta regla ni se agregan solicitudes por segmento.
Un límite persistente de la clave devuelve `MOVY_RATE_LIMITED` con HTTP de proveedor 429.
Si falla el respaldo de Movy, el cliente conserva su diagnóstico controlado, en lugar de
mostrar el fallo previo de Pages. Un error no reconocido usa un mensaje genérico sin
reenviar textos internos del proveedor.

La extracción limita la concurrencia a cuatro, cada servidor a siete segundos y el conjunto
a cuarenta segundos. Un 401 renueva el seed una vez; los fallos parciales conservan las fuentes
obtenidas. No filtra idiomas ni calidades, no comprueba videos antes de reproducirlos y unifica
duplicados por URL. Las etiquetas se conservan sin atribuir 4K por el nombre de un servidor.

Las fuentes reciben pase de sesión y encabezados de Movy mediante el transporte de Pages.
El cliente prioriza esa capa firmada en general. Para los CDNs HLS conocidos que tienen pase,
la capa firmada conserva los encabezados requeridos por Movy. Las fuentes sin pase conservan
la directa. Si la fuente ofrece `frameUrl` y el ajuste global lo permite, el cliente intenta
primero esa conexión y favorece la fuente entre las de igual prioridad de idioma. La consulta
de fuentes de Movy sigue siendo independiente de FrameXTV.

Si una ciudad ofrece varias calidades HLS con el mismo idioma, Ajustes ofrece
Automática y las calidades fijas. Automática comienza con la calidad ordenada de la
fuente y baja a otra variante de la misma ciudad cuando dos segmentos consecutivos
se acercan a agotar el búfer o cuando una pausa dura cuatro segundos. La calidad
fija evita esos cambios automáticos. Cambiar de variante conserva el segundo del
video, aunque puede producir una pausa breve. La subida automática no está
habilitada porque la prueba real introdujo una pausa al cambiar entre variantes.
Si Pages falla y el modo permite respaldo, se ejecuta el mismo extractor mediante CORS desde
el navegador. Las fuentes HLS de los CDNs conocidos reciben firma mediante attach;
las demás conservan conexión directa. Si Pages funciona, no se duplica la consulta. El modo
exclusivo Pages no inicia respaldo. El catálogo y su lista local incluyen Movy.

La suite usa fixtures sintéticos. Una consulta real obtuvo fuentes de Matrix y Chromium las
mostró en el selector; la reproducción no arrancó porque el proxy del entorno bloqueó los CDNs
con CONNECT 403 en aquella prueba.
Una prueba posterior del laboratorio para ID 969681 obtuvo 27 fuentes reales mediante respaldo
del navegador pese a un 502 provocado en Pages, con firma de las fuentes conocidas.
No se afirma que todos los servidores tengan cada título ni que entreguen la resolución declarada.
Una prueba posterior de Phoenix, con conexión firmada, sí decodificó video a 1920 × 800 y
reanudó desde el segundo 231. FGX-033 extendió el plazo para listas grandes de Movy y
limitó el búfer de fuentes 2160p: Chromium local reprodujo Phoenix a 1920 × 800 durante
31 segundos y Miami a 3840 × 1600 durante 35 segundos. La entrega real desde Cloudflare
Pages puede variar; no se acredita reproducción completa, identidad del contenido, audio
audible ni el funcionamiento de todas las ciudades.
FGX-034 amplió el margen UHD a 36–48 segundos con umbral de 64 MB. En una prueba local
de Miami firmada, reprodujo 71 segundos a 3840 × 1600 con 37–40 segundos cargados por
delante, sin cortes ni errores HLS. El margen sólo absorbe demoras pasajeras; si la
velocidad media de la conexión es menor que el video, seguirá agotándose.

## Recuperación de Movy con navegador remoto

Para películas, con `MOVY_BROWSER_ENABLED=true` y credenciales configuradas, Pages reutiliza una
respuesta reciente o da ocho segundos al extractor directo para reunir fuentes de las ciudades
disponibles. Si obtiene alguna, conserva los resultados aunque haya ciudades lentas. Si no obtiene
fuentes, Browser Run recupera el paquete de Miami de la página original con su propio plazo. Las
fuentes de ambos caminos reciben la firma habitual de Pages. Las series y los entornos sin Browser
Run operativo por configuración usan el extractor directo con su plazo completo.

La configuración requiere un account y un token limitado a Browser Run guardado como
secreto del servidor. Producción y previews usan credenciales independientes, con
alcance limitado a Browser Run. La credencial de producción no tiene el vencimiento
de siete días de la prueba experimental. Cada consulta tiene techo de 45 s en Browser Run (56 s para la consulta de Pages desde el cliente) y no reintenta límites del navegador. La captura
espera la marca de respuesta del script, con hasta quince segundos para observar la
consulta y cinco para leerla, en lugar de una pausa fija.
No guarda fuentes en D1 ni modifica requests por segmento. El plan gratuito tiene diez
minutos diarios de navegador; alcanzar ese límite no activa un plan pago.

La captura espera las consultas renovadas tras un 401 y no vuelve a usar la URL vencida.
Pages reutiliza las fuentes normalizadas durante 180 segundos en una caché con nombre
propio, separada del CDN público y con claves bajo el prefijo API protegido. Se separan
por origen de preview e id. Las firmas se generan después para cada sesión; las respuestas
al cliente conservan no-store. Esta caché es local al centro de datos y no coordina la cuota
global entre regiones. Dentro de una instancia del cliente, consultas idénticas pendientes
se comparten y se cancelan sólo cuando no quedan consumidores. No hay persistencia en D1.

La prueba manual de reproducción se prepara con `npm ci` y
`npx playwright install --with-deps chromium`; luego se ejecuta
`node scripts/probe-movy-native.mjs`. Requiere acceso a Movy y a su CDN.

Si también falla el respaldo, el diagnóstico conserva el error de Pages y los dos
intentos con códigos permitidos y estados HTTP; no incluye mensajes externos ni URLs.
Un rechazo de sesión no inicia respaldo.

La implementación experimental devuelve las variantes disponibles de Miami y marca el
resultado parcial; no acredita otras ciudades ni identidad visual del contenido. La
prueba de integración usa el Player y HLS reales con una sesión sintética local: no
valida credenciales de cuentas reales ni reproducción completa en la red del usuario.

## Excepción de Bowler

Bowler solo participa por elección manual. Por pedido del usuario, sus fuentes deben estar
identificadas como inglés o español: se descartan otros idiomas y los no identificados. Se leen
los campos explícitos de idioma y, si faltan, las etiquetas de calidad/nombre del proveedor.
El filtro no garantiza audio latino cuando el proveedor solo declara español.

Esta excepción no cambia la política de los demás proveedores. No reintroducir la política de
audio original que fue revertida ni los comprobadores previos antiguos. Las pruebas vigentes están
en `tests/sources.test.mjs`; los casos vigentes de los tres tests históricos de audio/proveedores se migraron en FGX-001.
Los casos de políticas retiradas no se reactivaron.

## Huecos conocidos

Un proveedor puede devolver un video incorrecto o un idioma mal etiquetado. No se realiza validación
visual del contenido.

Cuando se usa el extractor del navegador, las fuentes HLS conocidas reciben transporte firmado
por lotes mediante /api/frame/attach, incluso las ciudades adicionales. La validación cerrada y
sus límites están en [api-y-autenticacion.md](api-y-autenticacion.md). El intento tiene techo de
5 s y se cancela con la búsqueda. Fallar al firmar no elimina fuentes ni sus capas anteriores.

El orden visual de proveedores comienza con LatinoBrid y AIOStreams cuando están disponibles. Automático conserva su función y su posición.

## Inventario y prioridad personal

Si FrameXTV falla o supera dos segundos, el servidor devuelve el inventario local con `degraded: true`. Los complementos personales se resuelven en paralelo según los permisos de la cuenta.

En Automático se espera el inventario de la cuenta y se consultan, de a uno, Addon Latam, LatinoBrid y AIOStreams. Se omiten los que no están habilitados o ya se agotaron durante el intento. El orden no depende del historial de fallos ni del proveedor usado en otra ficha. Mientras FrameXTV esté pausado, Movy queda disponible en manual. La selección directa se respeta.

La salud local distingue las fuentes privadas mediante un identificador HMAC por cuenta, proveedor, contenido y ruta. Cuando varias opciones comparten ruta se incluye la consulta en el cálculo, por lo que una firma renovada puede reiniciar su historial.

## Recuperación web de AIOStreams y LatinoBrid

Con el complemento seleccionado o ya en reproducción, al agotarse los reintentos de lectura por HTTP 503 se respeta la espera del servidor. Si no se conoce el plazo se esperan cuatro segundos. La primera recuperación vuelve a abrir la fuente. Tras otro 503 se espera de nuevo y se prueba otra fuente del complemento o se vuelve a consultar si no queda ninguna. Una espera mayor a un minuto o un tercer 503 requieren intervención manual. HTTP 429 conserva su pausa manual.

Ante HTTP 401, 403 o 410 se vuelve a consultar una vez el mismo complemento y se busca el identificador del archivo anterior. Una reproducción estable durante 45 segundos restablece el presupuesto de recuperación. Se reutilizan el segundo de reproducción o salto, el idioma de audio preferido y el subtítulo integrado compatible con la misma etiqueta e idioma cuando está disponible.

## Preferencias de pistas

El historial sincroniza por título el idioma del audio y la elección manual de subtítulo integrado con idioma, etiqueta y condición de forzado. Se busca primero la variante exacta y después otra del mismo idioma. La numeración de pistas puede cambiar. Si falta una pista compatible se utiliza la selección habitual del reproductor.

Al cambiar de episodio se mantienen los idiomas, los subtítulos integrados o desactivados y la apariencia. Los archivos externos y las correcciones de tiempo son específicos del episodio.

En títulos nuevos cada cuenta usa sus propios ajustes locales de pistas en ese navegador. Las preferencias antiguas compartidas quedan para el modo local. Las copias de seguridad incluyen los ajustes de pistas de la cuenta activa.

## Tarjetas individuales (FGX-128)

El menú del reproductor separa Proveedores y Fuentes. Cada tarjeta conserva el índice de reproducción original al filtrar por idioma, calidad, códec y compatibilidad o al ordenar por tamaño. El cambio manual usa la posición actual y respeta las esperas del proveedor.

La recomendación combina el historial local reciente con la compatibilidad estimada de video. No inicia sondeos. Los datos técnicos provienen de categorías conocidas del complemento y se actualizan con las pistas y la conversión observadas durante la reproducción. No se muestran nombres de archivo ni enlaces del manifiesto.

## Límite global de LatinoBrid y AIOStreams (FGX-132)

Administración permite desactivar o reactivar para todas las cuentas el máximo de 15 000 000 000 bytes por archivo, inclusivo. Rige también para administradores y accesos compartidos. El ajuste torbox_size_limit se guarda en app_settings. Está activo por defecto, incluso ante fallos de lectura. La caché de cada instancia dura hasta 30 segundos.

Se filtran los archivos anunciados por encima del máximo antes de completar las 48 opciones. Si falta el tamaño anunciado se permite listar la fuente. El servidor comprueba cada respuesta antes de entregar video, incluidos los pases anteriores. En respuestas parciales usa el total de Content-Range y en respuestas completas usa Content-Length. Con el límite activo se rechazan tamaños no verificables y listas HLS que no acreditan el tamaño total. No interrumpe los bytes ya entregados o en curso.

## Ajustes web y selección automática (FGX-133)

El máximo de 15 GB es el predeterminado. Administración puede cambiarlo por un entero de 1 a 999 GB. Las vistas previas usan una clave separada de producción. Sigue vigente la validación en cada entrega.

La selección inicial de TorBox combina historial local, compatibilidad estimada, audio latino e inglés y tamaño declarado. Los fallos recientes penalizan la fuente. Se mantienen el filtro 1080p, las preferencias de calidad, la elección manual y la recuperación de FGX-122 y FGX-123.

## Pausa de FrameXTV (FGX-154)

Mientras `framePlaybackPaused` esté activo en `src/shared/frame-providers.js`, el inventario se arma localmente con Movy y los complementos visibles habilitados por cuenta. Esta regla tiene prioridad sobre el orden y los respaldos anteriores. No se consulta el inventario de FrameXTV. Sus enlaces de consulta devuelven 404 y el progreso se reanuda en Automático. La pausa no afecta a las fichas, el catálogo ni los subtítulos. Las pruebas históricas de integración usan la configuración activa para conservar la cobertura de la futura reactivación.

FGX-176. En preview, Pages usa el servicio privado MOVY_PREVIEW (frangaflix-movy-preview) para películas. El Worker workers/movy-preview.js recibe solo POST /movie/{id} y usa BROWSER.quickAction con opciones fijas, sin token REST. Desplegar junto con src/server/lib/movy-action.js y src/shared/movy-site.js cuando cambien. Producción conserva REST.

En Movy, las llamadas al servicio privado y a la verificación de credenciales usan redirección manual. Ningún destino redirigido recibe la consulta ni la credencial.

Las listas .m3u8 de Movy con pase firmado admiten hasta dos redirecciones HTTPS en el mismo origen autorizado. Las rutas relativas usan la ubicación final. El laboratorio muestra etapaMovy y httpProveedor si Pages devuelve un fallo de lista, sin publicar enlaces ni el cuerpo del proveedor.

Las listas firmadas de Movy conservan los estados HTTP 403, 404 y 410 del proveedor. Ante un 403 confirmado del manifiesto el reproductor pasa a otra fuente disponible y recuerda el enlace en memoria hasta tres minutos para evitar elegirlo automáticamente desde caché. El laboratorio mantiene la selección manual.

El manifiesto inicial firmado de Movy tiene 30 s hasta el primer byte y 35 s en total, sin reintentos de HLS sobre esa solicitud. El laboratorio informa la fuente y la espera si la prueba se interrumpe antes de recibir el manifiesto. Una interrupción no implica un rechazo del proveedor.

Cuando falla Movy, el diagnóstico ofrece la ficha pública del título en otra pestaña. Solo se incluyen el tipo y el identificador numérico de TMDB. La acción requiere un clic y no transfiere progreso ni credenciales.

## Vidy experimental

En Opciones de reproducción y ante errores de Movy se puede elegir Vidy manualmente. Pages comprueba los límites de acceso antes de devolver la ruta de película o episodio. El navegador conecta directamente con www.vidy.st en un iframe que inicialmente permite formularios y bloquea ventanas emergentes. Si Vidy rechaza el aislamiento, el usuario puede recargar la misma URL sin sandbox tras leer el aviso. La elección se descarta al cerrar. Cerrar elimina el iframe. No se importan eventos de progreso ni se contabilizan minutos o bytes del reproductor externo.
