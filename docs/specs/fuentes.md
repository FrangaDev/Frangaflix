# Fuentes y prioridad de idioma

`src/client/features/player/sources.js` normaliza los enlaces y ordena las fuentes: primero inglés, después idioma sin
identificar y luego otros idiomas, usando calidad como segundo criterio. En general no descarga
ni comprueba un video antes de probarlo en el reproductor. La disponibilidad depende de terceros.

El navegador conserva únicamente métricas agregadas locales de los proveedores que sí entregaron
fuentes: demora de consulta, cantidad de fuentes y cantidad de muestras. No incluye URLs, tokens
ni cookies. En Automático esa demora aporta una preferencia pequeña para el siguiente intento,
pero los éxitos, fallos recientes y el orden de respaldo conservan más peso: nunca se descarta un
proveedor ni se premia una respuesta rápida que no entregó fuentes.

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

Para fuentes envueltas, con pase propio válido, se prueba primero `signed`: evita exigir acceso
externo/CORS al navegador y conserva los encabezados del proveedor. Quedan `direct` y `frame`
como respaldos; `skipProxy` y los hosts directos conocidos conservan directa primero. Sin pase
válido no se agrega esa capa. Desactivar FrameXTV sólo quita `frame`. No se comprueba ni descarta
ninguna fuente antes de reproducir.

Cuando una conexión entrega reproducción real, se prueba primero para otras fuentes del mismo
proveedor y origen durante esa reproducción. Se conservan todas las capas como alternativas; la
preferencia sólo vive en memoria y se borra al iniciar otra reproducción. Una cabecera o una
lista descargada no alcanza para aprender esa preferencia.

La recuperación de Miner/Valkyrie/Barbarian puede ejecutarse en Pages usando protocolos de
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
Comparte el descifrador mvm1 con Miner, pero reúne su lista completa independientemente
de FrameXTV. Las series conservan temporada y episodio, sin sustituir otro título.
Movy aparece justo después de Miner en los selectores de proveedor y servidor.

La consulta de clave temporal permite un único reintento ante HTTP 429, compartiendo la
misma regla con los extractores de Miner/Valkyrie. Respeta `Retry-After` en segundos o fecha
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
El cliente prioriza esa capa firmada. Para los CDNs HLS conocidos que tienen pase, no ofrece
la directa porque el origen la rechaza sin los encabezados de Movy. Las fuentes sin pase
conservan la directa, sin consultar FrameXTV.

Si una ciudad ofrece varias calidades HLS con el mismo idioma, Ajustes ofrece
Automática y las calidades fijas. Automática comienza con la calidad ordenada de la
fuente y baja a otra variante de la misma ciudad cuando dos segmentos consecutivos
se acercan a agotar el búfer o cuando una pausa dura cuatro segundos. La calidad
fija evita esos cambios automáticos. Cambiar de variante conserva el segundo del
video, aunque puede producir una pausa breve. La subida automática no está
habilitada porque la prueba real introdujo una pausa al cambiar entre variantes.
Si Pages falla y el modo permite respaldo, se ejecuta el mismo extractor mediante CORS desde
el navegador. Las fuentes HLS de los tres CDNs conocidos reciben firma mediante attach;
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

## Recuperación experimental de Movy con navegador remoto

Si `MOVY_BROWSER_ENABLED=true`, las películas usan Browser Run para recuperar el
paquete de Miami de la página original; no se incrusta su reproductor. El paquete
se descifra con el protocolo compartido y las fuentes pasan por la firma y el proxy
habituales de Frangaflix. El navegador del usuario no contacta la API de claves.
Las series y los entornos sin esa variable conservan el extractor anterior.

La configuración requiere un account y un token limitado a Browser Run guardado como
secreto del servidor. Producción y previews usan credenciales independientes, con
alcance limitado a Browser Run. La credencial de producción no tiene el vencimiento
de siete días de la prueba experimental. Cada consulta tiene techo de 35 s y no reintenta límites del navegador. La captura
espera la marca de respuesta del script, con hasta quince segundos para observar la
consulta y cinco para leerla, en lugar de una pausa fija.
No guarda fuentes en D1 ni modifica requests por segmento. El plan gratuito tiene diez
minutos diarios de navegador; alcanzar ese límite no activa un plan pago.

La captura espera las consultas renovadas tras un 401 y no vuelve a usar la URL vencida.
Pages reutiliza las fuentes normalizadas durante 60 segundos en una caché con nombre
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

## Nuve+

Nuve+ usa el protocolo Stremio desde Pages y el reproductor propio. Aparece tras
Movy en el orden base sólo cuando `NUVE_MANIFEST_URL` es una URL válida de manifest
en ese entorno. Disponibilidad indica configuración local, no una comprobación de
cuenta o del video. Si falla el catálogo de FrameXTV, la consulta de proveedores
conserva Movy y Nuve+; con Nuve+ configurado espera como máximo cinco segundos a
ese catálogo. No envía la configuración privada ni el manifest al navegador.

El manifest decide los tipos y prefijos admitidos. Se traduce `tv` a `series` y
se conserva el sufijo `:temporada:episodio`. Se envía IMDb cuando está disponible;
si el servidor responde `NUVE_ID_REQUIRED`, el cliente usa la identificación de
títulos existente y reintenta una vez sólo si obtiene una coincidencia. No elige
candidatos ambiguos. TMDB sólo se utiliza si el manifest declara su prefijo.

Una consulta del servidor tiene techo total de 20 segundos, con cancelación y
sin redirecciones automáticas. El manifest tiene límite de 256 KB y streams de
2 MB. Se normalizan hasta 100 entradas, sin duplicados por URL ni comprobaciones
previas de video. El navegador conserva hasta 45 segundos para consulta e
identificación dentro del límite general de Sources. No inicia un extractor
externo ni reintenta rechazos HTTP, límites o fallos del addon.

Se admiten enlaces HTTPS de HLS y archivos de video. Los enlaces torrent,
externalUrl y los que requieren encabezados distintos de Referer/Origin no se
convierten en fuentes utilizables. HLS se reconoce por extensión, etiqueta HLS o
tipo/MIME declarado; los otros archivos usan la reproducción nativa. Su códec y
contenedor deben ser compatibles con el navegador: el adaptador no convierte
video. Las etiquetas no acreditan calidad efectiva, idioma ni identidad visual.

Las fuentes reutilizan las capas directa y firmada existentes, sin FrameXTV.
Nuve+ prioriza la firmada para resolver sus redirecciones y conserva la directa.
Su pase queda limitado a la URL exacta y permite hasta tres saltos HTTPS públicos
validados durante la petición real, sin pruebas previas de video. Los servicios de subtítulos de
Frangaflix se conservan; no se importan subtítulos del addon en esta versión.
El secreto es común al entorno y, por lo tanto, las cuentas privadas que pueden
reproducir consultan la misma cuenta de Nuve+. No se guardan enlaces en D1.

Para configurar: Pages → frangaflix → Settings → Variables and Secrets; seleccionar
Preview, agregar `NUVE_MANIFEST_URL` como secreto con el enlace completo obtenido
de NuveHub y guardar antes del nuevo despliegue. El entorno de producción tiene
configuración independiente. No poner el enlace en `wrangler.jsonc` ni en Git.
Las respuestas de configuración, incompatibilidad y consulta conservan mensajes
controlados. Los errores y el manifest originales nunca se reenvían.

La suite automatizada de esta integración utiliza fixtures sintéticos y no
acredita reproducción real ni Cast físico.
Una prueba remota del protocolo real recuperó una fuente de Ben 10 T1E1 que
redirige con 307 a un MKV; recibió 4096 bytes de su inicio. Esto no acredita
decodificación ni compatibilidad de sus códecs en el navegador del usuario.

La compilación de la rama `experimental/nuve-plus` admite una prueba remota
explícita de Ben 10 T1E1 con `NUVE_BUILD_PROBE=ben10-s01e01` y `CF_PAGES=1`.
Usa la credencial privada del entorno para comparar la primera fuente con rango
acotado, abierto y sin rango sólo si no obtuvo bytes. Sigue hasta tres
redirecciones HTTPS a destinos públicos validados y conserva como máximo 4096
bytes para clasificar el formato, sin guardarlos ni imprimirlos. El informe de
compilación sólo contiene valores controlados de HTTP, MIME, formato, rangos y
cantidades; nunca destinos ni secretos. Esta prueba no se ejecuta en producción ni
en el reproductor y su activación de Preview se retira después de usarla.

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
visual del contenido. Ver también [recuperación](../provider-recovery.md).

Cuando se usa el extractor del navegador, las fuentes HLS conocidas reciben transporte firmado
por lotes mediante /api/frame/attach, incluso las ciudades adicionales. La validación cerrada y
sus límites están en [api-y-autenticacion.md](api-y-autenticacion.md). El intento tiene techo de
5 s y se cancela con la búsqueda. Fallar al firmar no elimina fuentes ni sus capas anteriores.
