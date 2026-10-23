# Progreso: límite de consultas de proveedores

FGX-070 en `fgx-070-recuperar-limite-movy`, a partir de FGX-069 local.

- Informe del usuario: Movy para película 1083381, modo fallback, seed con HTTP 429.
- Implementado reintento único de clave temporal con Retry-After acotado y cancelación.
  Movy/Miner/Valkyrie comparten la regla; no cambia transporte multimedia ni D1.
- El respaldo informa su propio diagnóstico controlado; límite persistente distinguible.
- Nueve comprobaciones aisladas Node 24 pasaron; dos mutaciones detectadas y restauradas.
- Regresiones Vitest agregadas. Suite, formato/lint y build pendientes: no hay dependencias
  instaladas y la conexión al proxy falla. No publicar hasta validar con Node 22.
- Reproducción real y publicación pendientes. El código no elimina límites persistentes
  impuestos por servicios externos. Detalle y evidencia en `docs/tasks/FGX-070.md`.
