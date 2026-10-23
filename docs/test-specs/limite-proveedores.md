# Límite de consultas de proveedores

Entrada: clave temporal de Movy/Miner/Valkyrie y respaldo de Movy.
Sin escrituras D1 ni cambios en solicitudes por segmento. Red simulada.

| ID      | Nivel  | Caso                                  | Resultado                         | Estado                            |
| ------- | ------ | ------------------------------------- | --------------------------------- | --------------------------------- |
| LIM-P01 | server | Seed 429 y luego 200                  | Espera Retry-After, dos consultas | cubierto en ejecución 40022844972 |
| LIM-N01 | server | Seed 429 persistente                  | Dos consultas como máximo         | cubierto en ejecución 40022844972 |
| LIM-N02 | server | Retry-After mayor de 5 s              | Sin reintento anticipado          | cubierto en ejecución 40022844972 |
| LIM-S01 | server | Cancelación durante la espera         | Aborta sin segunda consulta       | cubierto en ejecución 40022844972 |
| LIM-N03 | server | Rechazo 403                           | Sin reintento                     | cubierto en ejecución 40022844972 |
| LIM-S02 | client | Pages falla y respaldo falla distinto | Diagnóstico del respaldo          | cubierto en ejecución 40022844972 |

La suite existente cubre respaldo exitoso, Pages exclusivo, fuentes parciales y renovación 401.
La reproducción del proveedor real queda pendiente: no se acredita con fixtures.

Los seis casos principales se comprobaron además con un script aislado de Node, sin Vitest.
Se añadieron también la fecha HTTP (LIM-P02) y el código de límite de Movy (LIM-N04).
GitHub Actions ejecutó la suite completa: 338 pruebas pasaron en 70 archivos con Node 22.23.3.
