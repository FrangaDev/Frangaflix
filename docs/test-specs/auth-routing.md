# Spec de tests: contratos de autorización (`ROUTE`)

Se prueba la cadena middleware → handler, con sesiones en D1 en memoria y fetch simulado.
No se cambia la lógica del servidor. Los casos protegen la futura migración a Hono.

| ID        | Caso                                            | Resultado observable            | Estado  | Test                       |
| --------- | ----------------------------------------------- | ------------------------------- | ------- | -------------------------- |
| ROUTE-H01 | POST login sin sesión previa                    | 200 y cookie de sesión          | new     | api-auth-contract.test.mjs |
| ROUTE-N01 | Proveedor sin cookie, prefijo normal y heredado | 401 y sin fetch al proveedor    | new     | api-auth-contract.test.mjs |
| ROUTE-H02 | GET session con cookie                          | 200 y usuario                   | new     | api-auth-contract.test.mjs |
| ROUTE-N02 | POST session con cookie                         | 405; el ingreso no usa esa ruta | new     | api-auth-contract.test.mjs |
| ROUTE-H03 | Proveedor con cookie                            | 200 a través del middleware     | new     | api-auth-contract.test.mjs |
| ROUTE-H04 | POST prepare con cookie y GET media sin cookie  | 200, CORS y bytes de video      | new     | api-auth-contract.test.mjs |
| ROUTE-H05 | OPTIONS Cast sin pase/cookie                    | 204 y CORS                      | new     | api-auth-contract.test.mjs |
| ROUTE-N03 | GET Cast sin pase                               | 401                             | new     | api-auth-contract.test.mjs |
| ROUTE-S01 | Pase adulterado y sesión revocada               | 401                             | covered | cast-api.test.mjs          |

Mutación propuesta: incluir `/api/cast/` en el middleware de cookie debe romper ROUTE-H04.
Restaurar siempre el archivo y verificar el diff. La CI se prueba además con un fallo controlado
de `npm test` en una carpeta temporal: no debe ejecutarse el build posterior.

Validación: los casos nuevos pasaron con Node 22.23.3. La mutación de cookie obligatoria
en Cast produjo el fallo esperado de ROUTE-H04 y se restauró; no quedaron cambios en el middleware.
