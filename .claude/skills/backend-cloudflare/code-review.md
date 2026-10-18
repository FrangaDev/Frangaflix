# Revisión de backend

Contra `.claude/rules/rules.md`, `rules/languages/api.md`, `rules/languages/security.md` y
`.claude/practices/practices.md`. Reportar bloqueante / corregir / detalle con `archivo:línea` y un
arreglo.

## Estructura

- El adaptador o el handler de Hono no tiene lógica; la validación y la lógica están aparte.
- Rutas de proveedores con cookie según el contrato; Cast media/subtitle con pase firmado,
  sin exigir cookie a la TV y conservando OPTIONS público.
- Formato de error del proyecto (`{error}` en rutas nuevas) y `Cache-Control` correcto.

## Correctitud

- Toda entrada validada: parámetros en lista blanca, regex anclados, longitud, tipos, `Range`.
- Timeouts y cancelación en cada `fetch`; cuerpos cancelados (`response.body?.cancel()`) cuando no
  se usan.
- Sin redirecciones automáticas; sin destinos fuera de la lista blanca.
- Escrituras múltiples en D1 dentro de `DB.batch` cuando tienen que ser atómicas.
- Nada de texto interno de errores hacia el cliente.

## Auth y sesiones

- Se usa `account-auth.js`; nada de verificación de sesión hecha a mano.
- Acciones de admin verifican `ADMIN_USERNAME` en el servidor.
- Límite de intentos en todo lo que verifique contraseñas.

## Plan gratuito

- Requests por segmento y lecturas de D1 por request no aumentan sin justificación.

## Migraciones

- Migración nueva (nunca una editada), aditiva o con plan de vuelta atrás en la tarea.

## Tests

- Positivo y negativo por ruta; D1 con la fixture; proveedores con `fetch` simulado.
