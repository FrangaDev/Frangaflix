# Router Hono

Entrada: Request original y bindings de Pages. Salida: Response del handler sin leer ni rearmar
cuerpos de video; el router no agrega consultas D1 ni peticiones externas.

| ID      | Entrada                                                   | Resultado esperado                                              | Estado                          |
| ------- | --------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------- |
| HON-H01 | Login y proveedores con cookie, prefijo normal y heredado | 200 y misma respuesta del handler                               | covered por api-auth-contract   |
| HON-N01 | Proveedor/subtítulos sin sesión con cuentas activas       | 401, mensaje previo y private/no-store, sin fetch               | todo                            |
| HON-N02 | Cuentas activas sin DB                                    | 503 y mensaje previo, sin stack                                 | todo                            |
| HON-H02 | Flag ausente/false/booleano true                          | No activa el middleware; delega sin cambio de método            | todo                            |
| HON-H03 | Cast media/subtitle, sin cookie y pase válido             | Contenido, CORS, Range y revocación sin cambios                 | covered por cast-api/cast-proxy |
| HON-H04 | OPTIONS Cast sin cookie ni pase                           | 204 y CORS, sin consulta D1                                     | todo                            |
| HON-H05 | HEAD Cast y métodos inválidos del resto                   | Códigos y encabezados idénticos al handler; HEAD sin cuerpo     | todo                            |
| HON-N03 | Ruta desconocida /api y prefijo parecido                  | 404 JSON sin exponer detalles; no usar ruta de proveedor        | todo                            |
| HON-H06 | Entrada única Pages                                       | Conserva bindings y enrutamiento; no requiere sesión para login | todo                            |

Las pruebas de Cast existentes pasan por app.fetch conservando sus aserciones de streaming,
reescritura de listas, subtítulos VTT, alcance y revocación. No prueban un Chromecast físico.

HON-N04: un fallo inesperado de bindings devuelve 500 JSON genérico y no-store (new, router.test.js).
Los 16 casos de router.test.js pasan con D1 en memoria. Seis mutaciones fueron detectadas y
restauradas: quitar auth, cambiar el flag estricto, exigir cookie a Cast, cambiar 404, cambiar
500 y perder bindings de Pages. Las pruebas Cast recorren ahora el router completo sin perder
sus aserciones. La entrada de Pages se comprobó también con una base D1 local ficticia.
