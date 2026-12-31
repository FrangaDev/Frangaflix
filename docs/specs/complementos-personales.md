# Complementos personales de reproducción

En **Tu cuenta → Administrar complementos**, cada usuario pega el enlace personal de
instalación de Addon Latam, LatinoBrid o AIOStreams. Puede conectar, actualizar o desconectar cada uno.
Frangaflix valida el manifiesto contra el proveedor antes de cambiar la configuración.
Un manifiesto rechazado deja activa la conexión anterior. El menú de servidores se
actualiza al conectar o desconectar.

Sólo aparecen las conexiones de la cuenta activa. El panel muestra el estado y nunca
vuelve a mostrar el enlace. El servidor almacena el enlace cifrado en D1 por cuenta y
proveedor. La exportación de la biblioteca no incluye complementos.

## Contrato

- `GET /api/account/addons` devuelve identificadores en `connected`.
- `PUT /api/account/addons` valida una sesión del mismo origen y recibe `provider`
  y `url`. Un valor `null` desconecta. El enlace debe terminar en `/manifest.json`,
  pertenecer al proveedor y anunciar el recurso `stream`. Pages admite hasta tres
  redirecciones HTTPS dentro de los dominios del mismo complemento. Conserva el
  manifiesto canónico para consultar fuentes. Distingue errores de red, tiempo de
  espera, redirecciones rechazadas y respuestas fuera del formato del manifiesto.
- `/api/frame/providers` incluye sólo las conexiones de la cuenta activa.
  `/api/frame/stream` obtiene el enlace de esa cuenta y consulta el video por
  IMDb o TMDB según los prefijos admitidos. Las series incluyen temporada y episodio.
- El reproductor recibe URLs HTTPS de medios con los transportes existentes. Las
  respuestas con torrents o acciones de apertura externa sin URL de video no
  representan fuentes reproducibles en el navegador.

## Matroska de Nuve+

Frangaflix excluye las fuentes que Nuve+ publica como 4K, UHD o 2160p antes de crear los
pases de reproducción. Cuando todas las opciones compatibles son 4K, el selector y el
laboratorio informan que Nuve+ no ofreció una fuente compatible fuera de esa resolución.

El reproductor local puede abrir Matroska y WebM por su conexión firmada. En archivos que
Nuve+ no identifica como MKV, Pages compara los primeros 4 KiB con la firma del contenedor.
Una firma Matroska o WebM habilita la misma reproducción aunque la URL no indique el formato. Los pases de Nuve+ son opacos y pertenecen a la sesión que consultó la fuente.
El lector solicita rangos binarios de hasta 2 MiB. Pages valida el rango de origen y entrega los
bytes completos mediante una respuesta HTTP 200 con el intervalo en `X-Nuve-Range`. Si la entrega
binaria falla, el reproductor conserva el respaldo autenticado en Base64. El lector puede reducir
el tamaño de los bloques a 1 MiB cuando se agota el tiempo. Cada tramo pequeño en Base64 admite
un reintento ante una falla temporal de red, un tiempo de espera agotado o una entrega incompleta.
Los rangos y las redirecciones se validan en Pages y no se guardan en caché persistente.

Si el servidor de medios devuelve HTTP 429, Pages transmite el `Retry-After` válido. El lector
cancela las precargas pendientes sin lector y atiende los rangos solicitados de a uno. Puede
reintentar el mismo rango una vez, con un intervalo máximo de 12 segundos y una espera de
tres segundos cuando falta un plazo válido. Los rangos ya descargados siguen disponibles.

Cuando se conoce el tamaño del archivo, el respaldo puede solicitar en paralelo dos tramos de
lectura cuando anticipa el siguiente. Tras reducir el tamaño a 1 MiB, cada bloque se puede
usar apenas llega, con su propio reintento. El tiempo acumulado de las solicitudes incluye las
que transcurren en paralelo.

El reproductor conserva el video comprimido cuando el navegador admite su códec. Puede empaquetarlo
en MP4 fragmentado o WebM. Si la pista original no se puede usar, el reproductor puede convertirla
a Opus o AAC estéreo según el soporte del navegador. En MP4, comprueba HEVC con el identificador
`hvc1` que escribe el muxer. **Audio** permite
elegir las pistas disponibles, incluido español latino e inglés cuando el archivo las identifica.
**Subtítulos** permite elegir o apagar las pistas de texto integradas y seguir usando los
subtítulos externos. Los subtítulos de imagen se muestran como formatos sin soporte.

Al iniciar un archivo de Nuve+, la selección automática prioriza una pista integrada de texto,
según el idioma preferido y con prioridad para una pista completa. Se respetan los subtítulos
desactivados y la versión externa guardada explícitamente. Al empezar desde el inicio, el lector
puede mostrar los primeros textos sin descargar el índice del final del archivo. El laboratorio
también activa una pista integrada e informa cuándo quedó listo el primer texto.

Si el navegador no acepta una salida que conserve HEVC, Frangaflix puede convertir el video
localmente a H.264 o VP8 con WebCodecs. Si falta el decodificador HEVC nativo, la alternativa
usa un worker WebAssembly para perfiles Main y Main 10 compatibles. La conversión se limita a
1920 × 1080 a 24 fps, sin ampliar la resolución de una fuente más chica. Conserva 1280 × 720
como respaldo si no se puede iniciar a la resolución mayor. El rendimiento depende del equipo y
de la conexión. Cuando se convierte el
video, el arranque espera hasta tener seis segundos de búfer o hasta que termine el archivo. El
lector puede anticipar hasta 4 MiB durante la lectura binaria secuencial si conserva el video
original. Eso equivale a dos bloques normales o cuatro bloques cuando se reducen a 1 MiB tras
un timeout. En las demás lecturas anticipa un bloque.

Con AV1 compatible, se prefiere WebM si admite las pistas de salida. El primer fragmento comienza
en un fotograma clave y los siguientes conservan las referencias de video dentro del mismo
búfer. Esto permite entregar los fragmentos en intervalos de aproximadamente dos segundos.
La reproducción espera cuatro segundos de reserva al abrir la fuente y tres al reanudar un
salto. Para una salida AV1 en MP4, el reproductor puede mostrar la imagen del destino mientras
completa la reserva antes de reanudar automáticamente. Espera cuatro segundos de video, o doce
si el primer fragmento tardó en prepararse tanto como su propia duración. Si se reanuda a mano
antes, el video conserva el avance al terminar de llenar el búfer. Cerca del final usa el video
que queda disponible.

Los saltos dentro del búfer usan los fragmentos que ya están en el reproductor. Si el destino
queda hasta 12 segundos por delante del final del búfer, el reproductor da hasta nueve segundos
a la conversión en curso. Para destinos más lejanos o para retrocesos fuera del búfer, abre la
conversión desde el fotograma clave anterior al destino. Al reiniciar por un salto, reanuda con
dos segundos de reserva si está convirtiendo el video, o con el final disponible para un salto
cerca del cierre del archivo.

Cuando se abre una nueva posición, el reproductor prepara el video y el audio del destino antes
de reanudar la lectura de subtítulos integrados. El laboratorio mide cuándo entra al búfer el
primer fragmento, cuánto tarda en presentarse el primer cuadro en el destino y el tráfico total
del lector durante el salto. Durante la reproducción registra el tiempo que duró cada corte
por falta de búfer cuando vuelve a reproducir.

Al sustituir una conversión que ya estaba lista, el demuxer deja de esperar las lecturas del
tramo anterior. En saltos lejanos o retrocesos fuera del búfer, se cancelan las solicitudes
anticipadas que siguen pendientes y que todavía no pidió ningún lector. Las lecturas
solicitadas y los bloques ya descargados se pueden reutilizar. El informe de rangos cuenta
las solicitudes anticipadas canceladas sin registrarlas como fallos de conexión.

Cuando se convierten el video y el audio, el reproductor decodifica los cuadros previos que
necesita y empieza a codificar en el destino. El reproductor principal da hasta 90 segundos a
la preparación de un salto fuera del búfer. Elegir o retomar Nuve+ mantiene ese proveedor
ante un fallo. **Reintentar** vuelve a consultar Nuve+ en el minuto solicitado. **Cambiar
fuente** permite buscar otro proveedor desde el mismo minuto.

## Prueba de Nuve+ en Frangaflix Portable

La distribución experimental para Windows x64 usa la cuenta de Frangaflix. Para un archivo
firmado de Nuve+, la aplicación entrega el archivo por rangos al motor nativo con la sesión
activa y muestra el video en la ventana principal. La barra y el menú de Frangaflix manejan
los saltos, las pistas, los subtítulos y su apariencia. El contador muestra el punto elegido
mientras espera el nuevo tramo. El progreso se registra en la ficha de origen.

## Archivos de LAT-ADD

Los archivos compatibles de LAT-ADD usan la misma reproducción por rangos que Nuve+.
Pages reconoce Matroska y WebM por sus datos de origen o por la firma
del archivo. Ambos contenedores habilitan el reproductor compatible, las pistas de audio y
los subtítulos integrados. Los MP4 usan reproducción nativa y las listas HLS usan el
transporte firmado. Si el archivo necesita encabezados de origen o su URL incluye la clave de
instalación, el navegador recibe solo un pase opaco limitado a la sesión. El laboratorio
distingue una lista vacía, una respuesta inválida y una lista sin fuentes compatibles.

Si falla la consulta inicial, la ficha distingue la sesión, el enlace del complemento y la
respuesta del proveedor. Muestra el código HTTP de un fallo de servicio o de un límite de
consultas cuando está disponible. Pages reintenta una vez una consulta de fuentes de LAT-ADD
ante HTTP 502, 503 o 504 si el proveedor no indicó `Retry-After`.

Si LAT-ADD se elige, se retoma o ya empezó a reproducir, queda seleccionado frente a un fallo.
Sus archivos MKV y WebM usan la conexión firmada con el lector por rangos. Si esa lectura
falla, el diagnóstico conserva la etapa y el último HTTP del lector cuando está disponible.
El reproductor busca otra fuente del complemento en el mismo minuto y, si agota las fuentes
disponibles, vuelve a consultar LAT-ADD una vez en esa reproducción para obtener enlaces vigentes.
**Reintentar** consulta LAT-ADD desde el minuto del fallo o el destino del salto.
**Cambiar fuente** busca otro proveedor desde ese mismo minuto.

Si un 429 pide más tiempo o persiste tras el reintento del rango, la ficha mantiene LAT-ADD y
muestra la espera solicitada. **Reintentar** vuelve a consultar en el mismo minuto cuando
vence esa espera. **Cambiar fuente** sigue disponible.

## AIOStreams con TorBox

El enlace se copia desde **Save & Install** en la instancia donde TorBox está configurado.
Pages admite las instancias públicas registradas, incluida Midnight Stable. El operador puede
habilitar otros dominios concretos con `AIOSTREAMS_HOSTS`, separados por comas. La ficha
consulta el recurso Stremio `stream` para el título o el episodio.

La consulta admite hasta 4 MiB de JSON. Pages espera hasta 40 segundos para obtener la lista.
Si la instancia responde 502, 503 o 504 sin indicar `Retry-After`, espera un segundo y prueba
una vez más dentro del mismo plazo. El navegador da 45 segundos a la consulta.
El diagnóstico distingue el exceso de tamaño, una
página HTML y un JSON inválido o sin fuentes. Conserva el HTTP del proveedor cuando responde.

Frangaflix abre los enlaces de reproducción de la instancia conectada, del CDN de TorBox,
del resolutor de Torrentio para TorBox y de la ruta de archivo de la API oficial de TorBox
mediante pases opacos. Al resolver un archivo redirigido, el reproductor reutiliza el pase
del CDN para los rangos siguientes. Los archivos MKV y WebM usan el lector compartido
de pistas integradas. Los MP4 y las listas HLS usan sus modos de reproducción existentes.
El lector de archivos de AIOStreams y LatinoBrid pide un rango a la vez. Ajusta la reserva
objetivo de 24 a 32 segundos según el caudal de bloques de audio y video de al menos 1 MiB,
el consumo medio del archivo y la velocidad de reproducción. El cálculo por tamaño puede
reducir el objetivo hasta 12 segundos. No se adelantan solicitudes paralelas.

Los saltos dentro del búfer reutilizan el video disponible. Hasta 12 segundos más allá del
final cargado se espera de 1,5 a 4 segundos antes de reiniciar la conversión. Los saltos
lejanos consecutivos se agrupan durante 150 ms. Los controles mantienen el destino y la
duración mientras cambia el flujo y permiten corregir el minuto durante la carga.

El reproductor y el laboratorio consultan la cabecera del archivo en Pages.
Cuando el servidor anuncia `rangeMode: stream`, el cliente pide el rango con `X-Nuve-Range`.
Pages comprueba la respuesta 206 y el intervalo del proveedor. Si conoce la longitud y coincide,
transmite el cuerpo como HTTP 200 con el intervalo en `X-Nuve-Range`. El navegador valida el
intervalo, el total del archivo y los bytes recibidos antes de usar el bloque. Ante un cuerpo
incompleto intenta `Range` con HTTP 206 y, en última instancia, JSON de hasta 1 MiB de video.
Vuelve a probar la transmisión principal al minuto. La caché compartida en memoria reserva
hasta 40 MiB. El laboratorio identifica esta versión como FGX-112 y cuenta los rangos que
Pages transmitió directamente en `rangosNuve.binario.stream`. La lectura de pistas de subtítulos
integrados empieza al estar listo el video. Ante HTTP 503, el lector respeta `Retry-After`.
Si el proveedor o Pages devuelven 503 en un rango de audio o video de más de 1 MiB,
salvo un fallo de sesión identificado, el reintento y las siguientes
lecturas pasan a rangos de hasta 1 MiB. Un 503 en un rango que solo leen los subtítulos
interrumpe esa pista y aplica la misma espera antes de que el video pueda pedir otro rango.
El laboratorio conserva el tamaño, el
desplazamiento y el tipo de lectura de cada 503 que detiene una prueba, incluso al elegir otra
fuente. El informe distingue el HTTP de Pages y del origen e identifica el tramo de AIOStreams,
Torrentio o TorBox que devuelve el 503 cuando Pages recibe esa respuesta.
Si falta el plazo, espera un segundo o cuatro con al menos seis segundos de reserva.
Tras el primer reintento admite hasta dos reintentos adicionales si el búfer cubre la espera
con dos segundos de margen. El informe incluye el identificador CF-Ray cuando Pages lo entrega.
Si Pages indica que falló al verificar la sesión, el diagnóstico lo muestra. Si se agotan los
reintentos o el plazo supera 12 segundos, AIOStreams reproduce lo que queda en el búfer antes
de mostrar el aviso. La ficha conserva el minuto y **Otra fuente de AIOStreams** permite abrir
un archivo disponible del mismo complemento desde ese punto al terminar la espera indicada.
En una lectura de rango con pase de sesión, Pages repite una consulta de D1 si esta falla antes
de pedir el bloque al proveedor. La consulta sigue verificando la vigencia de la sesión y el
estado de la cuenta.
AIOStreams y LatinoBrid ordenan las fuentes antes de limitar la respuesta a 48.
Se evalúan resolución declarada, nombre, archivo, descripción y ruta del archivo en ese orden.
Se priorizan 1080p con audio latino H.264, dual latino H.264, latino HEVC compatible,
otras opciones de 1080p y finalmente 720p. Las fuentes sin resolución son de elección manual.
Se conservan los filtros de destino, permisos y tamaño. El laboratorio cuenta resoluciones y
motivos de descarte sin publicar enlaces privados.
La redirección de video admite los dominios de CDN publicados por TorBox, incluido `tb-cdn.cx`.
El laboratorio informa el HTTP y el código de un fallo al resolver o leer el primer rango, y
detiene ese intento. [Dominios de TorBox](https://support.torbox.app/en/articles/12667085-torbox-is-being-blocked-by-my-anti-virus-software)

## Configuración

Aplicar las migraciones `0004_account_addons.sql`, `0005_production_addons.sql`, `0006_lat_add.sql`
y `0007_aiostreams.sql`.
Pages configura `ADDONS_ENCRYPTION_KEY` como secreto de 32 bytes en hexadecimal en
cada entorno. `ADDONS_STORAGE_SCOPE=production` usa la tabla de producción. Las
previews conservan la tabla original. LAT-ADD guarda su conexión en `account_lat_add`,
con filas separadas por cuenta y entorno. Cada entorno mantiene su propia clave y sus
conexiones. Si se cambia la clave de un entorno, se deben volver a conectar sus enlaces.

## Huecos conocidos

Los proveedores requieren enlaces personales válidos y pueden limitar el acceso a
algunos títulos. La compatibilidad efectiva depende del formato, el servidor de
medios y el navegador.

Nuve+ y LAT-ADD quedan ocultos en Complementos, el laboratorio y el selector de fuentes. Se conservan las conexiones previas y el motor multimedia compartido.
