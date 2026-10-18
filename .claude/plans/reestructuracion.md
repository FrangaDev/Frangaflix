# Plan: reestructuración

La propuesta canónica, contratos y criterios de rollback están en
[docs/reestructuracion.md](../../docs/reestructuracion.md). No mantener una segunda secuencia de
etapas en este archivo.

Orden vigente: FGX-006 (base/CI) → FGX-001 (limpieza) → FGX-002 (formato/lint) → FGX-003
(Vitest) → FGX-004 (Hono) → FGX-007 (Vite con scripts clásicos copiados) → FGX-005 (módulos).

FGX-006 mantiene el build actual y las suites activas. Las tareas pendientes no se implementan
por el solo hecho de incorporar este harness. El estado actual está en `progress/reestructuracion.md`.

Hono es organización del router, no una reducción de requests ni una solución de Cast. La separación
por features se compone desde main mediante contratos; no mover toda la lógica a core/store.
