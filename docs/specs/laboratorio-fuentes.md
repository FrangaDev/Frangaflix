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
6. En los archivos Matroska y WebM de LAT-ADD y Nuve+, usar **Audio** y **Subtítulos integrados**
   debajo del video para elegir las pistas detectadas o apagar los subtítulos. El laboratorio
   indica qué subtítulos tienen un formato sin soporte.
7. Copiar el diagnóstico. **Detener todo** cancela la consulta y la reproducción.

La resolución reutiliza `createSources`: autenticación, firma, normalización, límites,
cancelación, selección de proveedores y la excepción de Bowler conservan los contratos de [fuentes](fuentes.md).
La ruta `/laboratorio/` verifica en Pages una sesión administradora antes de entregar la página.
El propio frontend vuelve a verificarla antes de montar las pruebas.
Nuve+, LAT-ADD y Addon Latam usan los [complementos personales](complementos-personales.md)
de esa misma cuenta. Al elegirlos, el laboratorio muestra el estado de conexión,
permite ingresar un IMDb si hace falta y usa exclusivamente Pages. El informe
omite el enlace personal y conserva códigos de diagnóstico conocidos. En los ajustes de una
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
y el HTTP del proveedor si fue devuelto. El texto externo de errores nunca se exporta. Movy en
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

Ante un 401 o 403 de Browser Run, el intento incluye `codigoCloudflare` si existe un código numérico válido. Se descartan mensajes y credenciales. Se admite el prefijo opcional `Authorization: Bearer`.

En preview, ante MOVY_BROWSER_AUTH de un administrador, el servidor verifica el secreto en Cloudflare como token de usuario y, si hace falta, de cuenta. El informe muestra solo `estadoCredencial`. La comprobación tiene un límite conjunto de tres segundos. Un token activo puede carecer del permiso Browser Run Edit para la cuenta.

FGX-176. El evento fuentes_disponibles de Movy identifica la vía confirmada (cache, directa, browser_run o navegador) sin registrar enlaces.
