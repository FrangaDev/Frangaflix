# Spec de tests: limpieza de plataforma (`CLEAN`)

Se conservan los handlers y el frontend. Solo cambian los adaptadores retirados, scripts y pruebas.

| ID        | Caso                                                 | Esperado                                                                         | Estado / destino                              |
| --------- | ---------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------- |
| CLEAN-H01 | Búsqueda y descarga latina de Subtitle Cat           | 200, path válido y lang es-419                                                   | migrar netlify.test a subtitlecat-api.test    |
| CLEAN-N01 | Subtitle Cat: dominio, origen y método inválidos     | mismos 502/403/405 actuales                                                      | migrar sin perder casos                       |
| CLEAN-H02 | Catálogo de proveedores                              | excluye id inválido, categoría ajena y deshabilitados de la selección disponible | ampliar sources.test                          |
| CLEAN-H03 | Fuente con headers vacíos y más de seis variantes    | todas se conservan, con prioridad de inglés                                      | ampliar sources.test                          |
| CLEAN-S01 | Fallback, cancelación y ningún fetch de video previo | se consulta la API, no la lista HLS ni sus segmentos                             | ampliar sources.test; cancelación ya cubierta |
| CLEAN-H04 | Deep links title/watch en Pages                      | HTML SPA y recursos correctos                                                    | routes.test + Wrangler local                  |
| CLEAN-H05 | Build/validate                                       | recursos, manifest, iconos, adaptadores y headers presentes                      | validar sobre dist                            |
| CLEAN-N02 | JS ausente en dist                                   | validate falla, no declara éxito                                                 | mutación temporal de un recurso compilado     |

## Tests históricos

- audio.test.mjs: ranking global latino/original, inspección HLS y FxAudio eran de audio-policy.js,
  retirado. Se eliminan esas expectativas, no se reintroduce esa política. El ranking vigente de
  inglés/calidad y la excepción manual de Bowler se conservan en sources.test.
- providers.test.mjs: inventario válido, proveedores nuevos, fuentes posteriores a la sexta y
  headers vacíos se conservan. El recolector de todos los proveedores, needsAudioChoice y la
  migración que borraba la elección Bowler ya no corresponden al comportamiento actual.
- provider-fallback.test.mjs: se conservan API con metadatos, no inspección previa, selección manual
  y cancelación. El inventario explícito ahora delimita los proveedores disponibles; no se vuelve
  a consultar un proveedor que el catálogo activo excluye.

Las pruebas actuales ya cubren los reintentos, fuentes duplicadas/inválidas, agotamiento, Bowler
manual, inglés/español y cancelación. No se elimina ningún caso todavía aplicable.

## Resultado

CLEAN-H01/N01 migrados a subtitlecat-api.test.mjs sin cambiar sus casos. CLEAN-H02/H03/S01
cubiertos en sources.test.mjs junto con la cobertura previa. CLEAN-H04 comprobado en Wrangler:
/, /title/movie/603 y /watch/4686/1/1 devuelven HTML 200; la interfaz muestra login sin errores de
JavaScript. CLEAN-H05 pasó en validate; CLEAN-N02 se comprobó retirando temporalmente dist/app.js.
La mutación que truncaba variantes a seis hizo fallar CLEAN-H03 y se restauró el archivo original.
