# Consulta y recuperación general de fuentes (FGX-019)

Entradas: título/episodio/proveedor, resultados asíncronos API/extractor, señales de cancelación,
progreso HTTP y fallos del reproductor. Salidas: fuente activa, alternativas y motivo controlado.
Sin cambios D1 ni comprobaciones previas de disponibilidad. Aplican todas las fuentes, no IDs fijos.

| ID      | Nivel  | Escenario                                                     | Resultado esperado                                              | Estado |
| ------- | ------ | ------------------------------------------------------------- | --------------------------------------------------------------- | ------ |
| REC-H01 | client | proveedor B responde mientras A/C siguen pendientes           | se cancelan A/C; sólo B y fallos reales quedan agotados         | new    |
| REC-S01 | client | B falla al reproducir, A fue cancelado al elegir B            | A vuelve a consultarse; no se excluye por haber sido iniciado   | new    |
| REC-S02 | client | resultado adicional de B después de recuperar por C           | no se agrega a C ni cambia su selector                          | new    |
| REC-B01 | client | video sin datos; progreso HTTP con bytes antes de 15 s        | continúa la misma fuente, hasta máximo 45 s                     | new    |
| REC-B02 | client | eventos de progreso sin bytes o repetidos                     | no renuevan el plazo de 15/8 s                                  | new    |
| REC-B03 | client | progreso constante; 44.999/45.000/45.001 s sin video          | no cambia antes del límite; al límite cambia; no revive después | new    |
| REC-S03 | client | progreso de una carga vieja tras cambiar de fuente/título     | no cancela ni renueva los timers de la nueva                    | new    |
| REC-H02 | client | fuente reproducida en conexión FrameXTV y otra del mismo host | se intenta primero la capa que funcionó, sin quitar otras       | new    |
| REC-N01 | client | host distinto o nueva reproducción                            | no hereda preferencias de transporte de otro host               | new    |
| REC-H03 | campo  | lista, init y primer segmento a través de frameRoute          | conserva HLS/bytes/rangos y permite inspeccionar metadata       | new    |

Los plazos son límites para detectar falta de video, no una garantía de terceros. Campo y
navegador del usuario se reportan por separado de las pruebas deterministas.

Casos adicionales implementados: REC-B04 (descarga directa con bytes mantiene la fuente),
REC-H04 (ciudad lenta no bloquea y conserva alternativas), REC-H05 (alternativas/subtítulos del
extractor sin esperar una API pendiente), REC-H06 (alternativa tardía no cambia a estado cargando).
Los casos cliente están en player-transport.test.js y sources-performance.test.js; el caso de
campo se documenta en FGX-019, separado de la suite sin red.

Se detectaron y restauraron doce mutaciones: cancelación, agotados, respuestas viejas, progreso,
límite 45 s, eventos viejos, bytes repetidos, preferencia de conexión, aislamiento de host,
entrega incremental, notificaciones y estado de reproducción.

REC-Q01 a REC-Q08: mejora de calidad tardía y retorno al respaldo; selección manual, Equilibrado,
idioma, pausa y Cast. Implementados en player-transport.test.js. Nueve mutaciones específicas
cubren esos límites, además de las doce de consulta/transporte.
