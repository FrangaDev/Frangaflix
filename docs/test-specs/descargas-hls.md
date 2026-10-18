# Descargas HLS y subtítulos

Entradas: fuente vigente, lista maestra/media, respuestas binarias y destino del navegador.
Salida: archivo MP4 fragmentado o TS con segmentos completos en orden, progreso y cancelación.
No modifica reproducción, D1, cuentas ni almacenamiento del servidor.

| ID      | Nivel/tipo       | Entrada                                          | Resultado esperado                                               | Estado  |
| ------- | ---------------- | ------------------------------------------------ | ---------------------------------------------------------------- | ------- |
| DL-H01  | client/feliz     | lista VOD con mapa fMP4 y segmentos              | inicialización una vez, segmentos en orden, extensión mp4        | new     |
| DL-H02  | client/feliz     | lista TS sin mapa                                | segmentos TS unidos, extensión ts                                | new     |
| DL-H03  | client/feliz     | maestra con variantes                            | elige altura solicitada; conserva referente/transporte del proxy | new     |
| DL-N01  | client/negativo  | live/cifrado/audio externo/discontinuidad        | error legible antes de escribir segmentos                        | new     |
| DL-N02  | client/negativo  | lista inválida/URL insegura/bucle de variantes   | rechazo sin guardar archivo                                      | new     |
| DL-B01  | client/límite    | rango explícito/implícito y respuesta incorrecta | bytes exactos o error; no aceptar 200 en lugar de 206            | new     |
| DL-B02  | client/límite    | tamaño total igual/superior a límite de memoria  | guarda al límite; aborta al exceder                              | new     |
| DL-S01  | client/estado    | cancelar durante lectura o escritura             | aborta red y destino; no informa completado                      | new     |
| DL-S02  | client/estado    | HTTP fallido/contenido no binario                | error y abort del archivo parcial                                | new     |
| DL-H04  | client/feliz     | cues activos con desfase                         | archivo VTT separado con tiempo aplicado                         | new     |
| DL-UI01 | client/UI        | render repetido durante descarga                 | progreso y cancelar se conservan; no duplica trabajos            | new     |
| DL-R01  | server/regresión | MP4 seguro y rechazo HLS como attachment MP4     | mismos contratos anteriores                                      | covered |

Casos ampliados en hls-download.test.js:

| ID      | Resultado cubierto                                                | Estado |
| ------- | ----------------------------------------------------------------- | ------ |
| DL-B03  | 1/2/3 como límite para una lista de dos fragmentos                | new    |
| DL-B04  | Lista al límite de bytes y justo por encima/debajo                | new    |
| DL-B05  | Cadena de dos listas con límite 1/2/3                             | new    |
| DL-B06  | Content-Range equivocado aunque coincida el tamaño                | new    |
| DL-B07  | Fragmento de 188 bytes frente a límite 187/188/189                | new    |
| DL-H05  | Proxy protegido mantiene referente y origen al resolver segmentos | new    |
| DL-UI02 | Guardado progresivo, nombre correcto, cierre y controles estables | new    |

Límites iniciales: lista 2 MiB, segmento 64 MiB, 20.000 segmentos, cuatro niveles de variantes;
memoria 256 MiB. Los bordes se ejercitan inyectando límites pequeños sobre los mismos caminos.

Resultado: 36 pruebas nuevas; cada caso individual detectó al menos una mutación. Se ejecutaron
27 mutaciones y se restauraron los archivos. Suite completa: 98 pruebas/35 archivos. No hay red
real en Vitest. Se verificó ensamblado/decodificación de clips sintéticos MP4/TS y reproducción MP4
nativa. Menú compilado a 1280/375 px: progreso, cancelación, selector simulado y Blob real.
