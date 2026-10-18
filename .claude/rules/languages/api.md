---
paths:
  - "server/**"
  - "functions/**"
  - "src/server/**"
---

# API

## Rutas
- Métodos HTTP correctos; las rutas de solo lectura responden a `GET` y rechazan el resto con 405.
- Toda ruta nueva se registra en el router único (después de `FGX-004`) o en `server/` con su
  adaptador en `functions/api/` (antes). La lógica nunca va en el adaptador.
- Las rutas que pasan por un proveedor o mueven video quedan detrás del middleware de auth.

## Respuestas
- JSON con `Cache-Control: no-store` (o `private, no-store` si depende del usuario).
- Formato de error para rutas nuevas: `{ "error": "mensaje en español para el usuario" }` con el
  código HTTP que corresponde. `frame.js` mantiene `{success:false,error}` hasta que una tarea lo
  unifique; el cliente depende de ese formato.
- Códigos: 400 entrada inválida, 401 sin sesión, 403 sin permiso u origen no permitido, 404 no
  existe, 405 método, 409 conflicto, 422 válido pero no procesable, 429 límite, 502 falla del
  proveedor, 503 no configurado.
- Nunca devolver el texto interno de una excepción.

## Validación
- Toda entrada se valida en el servidor: parámetros en lista blanca, tipos, formato con expresiones
  ancladas (`^…$`) y longitud máxima.
- Headers que se reenvían también se validan (`Range` solo `bytes=N-M`).
- Cuerpos JSON con tamaño máximo y forma verificada antes de usarlos.

## Proveedores
- `fetch` al proveedor con `redirect: 'manual'` o `'error'`, timeout y la señal del request.
- Respuestas del proveedor con tamaño máximo antes de parsear.
- URLs devueltas por el proveedor se reescriben a rutas propias solo si están en lista blanca.
