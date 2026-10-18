# D1

## Migraciones

- Archivos en `migrations/` con el formato `NNNN_descripcion.sql` (siguiente número libre).
- Se aplican con `npm run db:migrate` (Wrangler, base remota `frangaflix-users`). En local,
  `npx wrangler@4.151.0 d1 migrations apply frangaflix-users --local`.
- Nunca editar una migración que está en `main`; agregar una nueva.
- Preferir cambios aditivos (`CREATE TABLE IF NOT EXISTS`, columnas nuevas con default). Si un cambio
  no es aditivo, la tarea describe cómo volver atrás y qué pasa con los datos.
- Antes de activar una feature que depende de una tabla nueva, la migración tiene que estar aplicada
  en producción (mismo criterio que `ACCOUNTS_ENABLED`).

## Modelado

- `CHECK` para valores cerrados (`collection IN (...)`, booleanos `0/1`).
- Índices para las consultas frecuentes y para las limpiezas por vencimiento.
- Borrado lógico donde la sincronización lo necesita (`library_records.deleted`).
- Tiempos como enteros en milisegundos desde epoch, como el resto del esquema.

## Consultas

- Siempre `prepare(...).bind(...)`.
- Varias escrituras que van juntas, en un `DB.batch`.
- Limpiezas de filas vencidas (sesiones, intentos) dentro de operaciones que ya escriben, no en cada
  lectura.
- Contar lecturas: el plan gratuito permite 5 millones de filas leídas por día.

## Tests

- Comportamiento de D1 (restricciones, sesiones, límites, biblioteca) con `tests/d1-fixture.mjs`
  (`node:sqlite` con las migraciones reales). Nunca con mocks de `prepare`.
