# Laboratorio experimental de fuentes

Disponible en `/laboratorio/` para cuentas administradoras.
Tiene una entrada HTML y JavaScript propia; no monta la aplicación habitual, no escribe
historial, progreso o preferencias y no inicializa Cast.

## Uso

1. Iniciar sesión con una cuenta administradora.
2. Abrir `/laboratorio/` e ingresar ID TMDB, tipo y proveedor. Para una serie, indicar episodio.
3. Consultar fuentes. La opción predeterminada usa Pages; la alternativa habilita también el
   respaldo de extracción del navegador.
4. Elegir una fuente y una conexión. El segundo inicial permite comparar la reanudación.
5. Pulsar **Probar conexión**. Un error fatal detiene la prueba sin pasar a otra fuente.
6. Copiar el diagnóstico. **Detener todo** cancela la consulta y la reproducción.

La resolución reutiliza `createSources`: autenticación, firma, normalización, límites,
cancelación y la excepción de Bowler conservan los contratos de [fuentes](fuentes.md).
El inicio carga el catálogo autenticado de proveedores en ambos modos de consulta,
por lo que Nuve+ aparece cuando está configurado. IMDb es opcional; se conserva la
identificación existente cuando Nuve+ lo solicita. Los parámetros de URL id, tipo,
proveedor, IMDb y episodio pueden completar el formulario con valores validados.
La ruta `/laboratorio/` verifica en Pages una sesión administradora antes de entregar la página.
El propio frontend vuelve a verificarla antes de montar las pruebas. En los ajustes de una
cuenta administradora, «Laboratorio de fuentes» aparece inmediatamente debajo de
«Administrar usuarios» y abre esa ruta.
En la ficha normal también hay un panel compacto bajo el reproductor para consultar y elegir
proveedor, fuente y conexión del título abierto. Ese panel usa el reproductor habitual y sus
respaldos; está disponible para todas las cuentas y comienza plegado. El laboratorio independiente
sigue siendo la vista de diagnóstico aislada y reservada a administradores.
Con respaldo del navegador, también se consultan extractores cuando Pages ya devolvió fuentes;
las opciones nuevas se agregan sin reiniciar una prueba en curso.
La consulta desde Pages puede recuperar fuentes mediante sus extractores, además de la API.
Este laboratorio no identifica cuál de esas dos rutas internas respondió primero.

Las fuentes y sus enlaces sólo viven en memoria durante la página. No se exportan URLs ni
respuestas originales. Cambiar de consulta descarta las anteriores, incluidas respuestas tardías.
Las ciudades adicionales se agregan sin interrumpir la conexión en reproducción.

«Inspeccionar formato» es una prueba manual de la conexión seleccionada. Pide
`Range: bytes=0-4095`, lee hasta 4096 bytes y cancela el resto, con plazo de doce
segundos. No participa de la consulta normal, no descarta fuentes ni inicia video.
La inspección no pausa ni desmonta la reproducción activa y conserva la conexión
seleccionada. Detener, cambiar de fuente/conexión o consultar otro título cancela
la inspección pendiente y permite repetirla. El informe FGX-078.4 conserva HTTP,
MIME conocido, contenedor observado y bytes
leídos. Si la conexión responde una lista `#EXTM3U`, la fuente queda preparada para
probar HLS en esa sesión. La etiqueta «Archivo» indica la vía nativa, no una
confirmación del contenedor MP4. Cambiar de consulta descarta esa detección.
Un error de inspección conserva las fuentes y su reproducción normal; CORS puede
impedir inspeccionar una conexión directa aunque el video nativo pueda usarla.

En Nuve+ firmado, la inspección también compara el mismo rango 0–4095 dentro de
la Function y devuelve ese resultado en `servidor`. Usa el mismo
pase exacto y una segunda petición manual autenticada; no envía los bytes del
archivo en ese JSON. Ambos resultados incluyen sólo MIME/códecs conocidos y valores
numéricos de longitud/rango, además de fuente y conexión inspeccionadas. Esto permite
distinguir recepción en el servidor de recepción en el navegador sin atribuir un
error de códec a una respuesta vacía.
La marca propia y el conteo de la respuesta binaria identifican los bytes leídos
antes de enviarla; el informe también conserva si el navegador recibió un cuerpo.
También registra el valor de `Response.ok`, las lecturas realizadas y si el stream
terminó. La lectura se decide por estado HTTP 2xx, incluso si un envoltorio altera
`ok`. Si Fetch devuelve 2xx sin bytes, se compara mediante una única petición XHR
manual del mismo rango, con plazo de seis segundos. XHR cancela en encabezados si
falta Content-Length, supera 4096 o HTTP no es 2xx; también cancela al exceder el
límite en progreso. Sólo informa estado, cantidad y formato conocido; no transmite
cookies a otro origen. No modifica la reproducción ni el orden de fuentes.

Al copiar, el informe toma una instantánea del video aunque no haya eventos nuevos:
tiempo transcurrido desde Probar conexión, dimensiones, búfer, cuadros, readyState,
networkState, error numérico, pausa y silencio. Detener conserva la última
instantánea anterior al desmontaje del video, sin convertir su reinicio en fallo.

## Qué acredita cada señal

| Señal                    | Evidencia                                     | No acredita                                                      |
| ------------------------ | --------------------------------------------- | ---------------------------------------------------------------- |
| Fuentes disponibles      | El resolutor devolvió enlaces normalizados    | Que el video se pueda descargar                                  |
| Manifiesto recibido      | hls.js interpretó la lista                    | Que se pueda decodificar un segmento                             |
| Segmento recibido        | hls.js descargó un fragmento                  | Que haya cuadros visibles                                        |
| `playing`                | El elemento inició reproducción               | Una película completa sin cortes                                 |
| Primer cuadro presentado | `requestVideoFrameCallback` observó un cuadro | Audio correcto, identidad del contenido o estabilidad prolongada |

La resolución efectiva procede de `videoWidth`/`videoHeight`, no de la etiqueta comercial.
El contador corresponde a callbacks de cuadros desde el inicio de la prueba, no al contador total
del decodificador. Los navegadores sin esa API lo informan explícitamente. HLS nativo no ofrece
los eventos de manifiesto/segmentos de hls.js.

El informe tiene un máximo de 100 eventos. Incluye ID, proveedor, tipo/episodio, modo,
índice de fuente, conexión, segundo, dimensiones, buffer, cuadros observados y bytes/segmentos.
Los errores HLS incluyen fatalidad, categoría, HTTP observable y tipos/detalles de una lista
cerrada, además del segundo, readyState y código nativo. HTTP 0 no establece por sí solo un
fallo de red: puede acompañar errores de análisis, códec o búfer.
No se incluyen título libre, etiquetas del proveedor, URLs, pases, cookies ni excepciones crudas.
Desde FGX-030, una consulta fallida conserva el HTTP observable y, para Movy, un código conocido
y el HTTP del proveedor si fue devuelto. El texto externo de errores nunca se exporta.
FGX-077 también conserva los códigos controlados `NUVE_*` y su mensaje propio.
Movy en
modo fallback puede consultar la API desde el navegador si Pages falla y firmar HLS conocido;
el modo exclusivo Pages conserva el diagnóstico del servidor sin iniciar ese respaldo.
Desde FGX-031 se conservan códecs declarados con formato validado, servidor Movy conocido
y eventos seeking/seeked. Los bytes de fragmento usan estadísticas del evento/loader o tamaño
del payload; este puede haberse transferido al Worker. Es una medida de recepción, no una
garantía de parseo. Se siguen omitiendo campos o mensajes externos que no estén admitidos.
FGX-033 identifica la política HLS de Movy en el informe: da más tiempo a sus listas y
limita el búfer de las fuentes UHD para evitar llenar SourceBuffer.
FGX-034 informa los milisegundos de descarga y segundos de video declarados para cada
fragmento cuando HLS dispone de esos datos. Una descarga que tarda repetidamente más
que la duración de los fragmentos agota el búfer aunque éste sea amplio.

## Aislamiento y límites

Vite construye dos páginas explícitas, con una entrada modular cada una. La validación verifica
ambas contra el manifest y comprueba sus recursos. El laboratorio reutiliza el HLS vendorizado.
La página no incrusta FrameXTV ni necesita leer su iframe. No cambia endpoints, esquema D1,
transportes de producción o proveedores.

Por pedido del usuario en FGX-036, `env.preview` usa D1 `frangaflix-users` y los mismos
administradores que producción. Los nuevos despliegues aceptan las cuentas habituales y
comparten biblioteca, progreso y ajustes. Cada dominio requiere iniciar sesión por separado.
Las URLs de despliegues anteriores conservan su configuración; hay que abrir la nueva URL
o el alias actualizado de la rama. La base histórica `frangaflix-laboratorio` se conserva.

La suite automatizada simula las APIs multimedia y no garantiza la disponibilidad de cada
proveedor. Las pruebas locales automatizadas siguen usando sus fixtures y D1 de prueba.
