# Límite de consultas de proveedores

Entrada: clave temporal de Movy/Miner/Valkyrie y respaldo de Movy.
Sin escrituras D1 ni cambios en solicitudes por segmento. Red simulada.

| ID      | Nivel  | Caso                                  | Resultado                         | Estado                                   |
| ------- | ------ | ------------------------------------- | --------------------------------- | ---------------------------------------- |
| LIM-P01 | server | Seed 429 y luego 200                  | Espera Retry-After, dos consultas | implementado; ejecución Vitest pendiente |
| LIM-N01 | server | Seed 429 persistente                  | Dos consultas como máximo         | implementado; ejecución Vitest pendiente |
| LIM-N02 | server | Retry-After mayor de 5 s              | Sin reintento anticipado          | implementado; ejecución Vitest pendiente |
| LIM-S01 | server | Cancelación durante la espera         | Aborta sin segunda consulta       | implementado; ejecución Vitest pendiente |
| LIM-N03 | server | Rechazo 403                           | Sin reintento                     | implementado; ejecución Vitest pendiente |
| LIM-S02 | client | Pages falla y respaldo falla distinto | Diagnóstico del respaldo          | implementado; ejecución Vitest pendiente |

La suite existente cubre respaldo exitoso, Pages exclusivo, fuentes parciales y renovación 401.
La reproducción del proveedor real queda pendiente: no se acredita con fixtures.

Los seis casos principales se comprobaron además con un script aislado de Node, sin Vitest.
Se añadieron también la fecha HTTP (LIM-P02) y el código de límite de Movy (LIM-N04).
La suite completa está bloqueada por dependencias ausentes; no se marca como validada.
