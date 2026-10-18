# Transporte de Cast

Entrada: fuente, prepare autenticado, resultado del receptor y cambios de subtítulo. Salida:
LoadRequest dirigido al enlace público del proxy validado o al puente firmado; conserva minuto,
autoplay y pistas. No modifica autorización, CORS, D1 ni filtrado de proveedores.

| ID       | Tipo/nivel              | Entrada                                           | Resultado esperado                                     | Estado  |
| -------- | ----------------------- | ------------------------------------------------- | ------------------------------------------------------ | ------- |
| CAST-H01 | feliz/client            | prepare devuelve puente y alternativa pública     | primer envío directo, mismo minuto y pista             | new     |
| CAST-N01 | negativo/client         | fuente interna sin alternativa pública            | primer envío firmado; ningún enlace directo inventado  | new     |
| CAST-S01 | estado/client           | rechazo del envío directo                         | un reintento firmado; conserva minuto y autoplay       | covered |
| CAST-S02 | estado/client           | envío directo aceptado, receptor vacío            | reintento firmado al vencer el límite, sin desconectar | covered |
| CAST-S03 | estado/client           | ambos transportes fallan                          | no vuelve al primero; recuperación de fuente acotada   | new     |
| CAST-S04 | estado/client           | cambia subtítulo tras funcionar el puente         | nueva autorización conserva puente, minuto y pistas    | new     |
| CAST-R01 | regresión/client-server | cuentas, pases, subtítulos y controles existentes | todos los casos previos pasan                          | covered |

Los límites de 25/35 segundos y máximo de cuatro fuentes siguen cubiertos por cast.test.js.
CAST-S01/S02 pueden adaptar los casos de fallback ya existentes; las pruebas nuevas deben demostrar
fallo mediante mutación y restauración. Sin red real en Vitest. La TV física queda como verificación
externa, no reemplazada por los dobles del SDK.

Implementadas cuatro pruebas independientes en cast.test.js. Las cuatro mutaciones específicas
fueron detectadas y se restauró el archivo. La regresión conserva sus verificaciones y adapta el
orden de fallback. Resultado completo: 62 pruebas en 34 archivos. Recorrido de navegador con SDK
simulado a 1280/375 px sin errores; no constituye una prueba con receptor físico.
