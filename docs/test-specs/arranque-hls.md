# Arranque de fuentes protegidas y reanudación HLS (FGX-021)

Entrada: fuentes normalizadas, pase propio, posición guardada, fallos HTTP/HLS y cambio de capa.
Salida: transporte elegido, configuración HLS, minuto conservado y diagnóstico sin enlaces.
Pruebas sin red; las mediciones de campo se registran aparte en la tarea.

| ID      | Nivel     | Escenario                                          | Resultado esperado                                                    | Estado  |
| ------- | --------- | -------------------------------------------------- | --------------------------------------------------------------------- | ------- |
| ARR-H01 | client    | fuente envuelta con pase propio                    | firmada, directa, FrameXTV; URL canónica conservada                   | new     |
| ARR-N01 | client    | sin pase o pase externo                            | directa y FrameXTV (PERF-N09 existente)                               | covered |
| ARR-H02 | client    | skipProxy o host directo conocido con pase         | directa primero, conserva respaldo firmado                            | new     |
| ARR-H03 | client    | inicio guardado en 1797 s                          | startPosition 1797 antes de loadSource                                | new     |
| ARR-S01 | client    | falla una capa antes de metadata                   | nueva capa conserva startPosition 1797                                | new     |
| ARR-B01 | client    | inicio desde cero                                  | startPosition 0                                                       | new     |
| ARR-H04 | client    | falla directa y comienza capa firmada              | diagnóstico informa conexión activa Frangaflix y último fallo directa | new     |
| ARR-N02 | client    | fatal de red sin respuesta HTTP y con URL en error | motivo controlado, sin URL; distingue lista/segmento si se conoce     | new     |
| ARR-V01 | navegador | Backrooms Miner 2160p en red del usuario           | cuadro y resolución efectiva 3840×2080, también al reanudar           | todo    |

ARR-S02 (player-transport.test.js): integración de normalización y montaje; agota las tres
conexiones de 2160p en el minuto 1797 antes de bajar a 720p.

Antes del cambio fallaron seis regresiones (posición, diagnóstico y orden de transportes).
Después, siete mutaciones detectadas y restauradas: orden firmado, excepciones directas, minuto
guardado, inicio cero, conexión activa, motivo controlado y recuperación de la misma fuente.
Los casos automáticos están en tests/client/player-transport.test.js. El caso de navegador
ARR-V01 queda pendiente.
