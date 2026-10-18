# Progreso: reestructuración

- FGX-006: plan unificado, contratos y validación previa al build de Pages.
- FGX-001: limpieza de adaptadores y pruebas exclusivas de Cloudflare.
- FGX-002: Prettier/ESLint y formato separado con ignore-revs.
- FGX-003: Vitest 5.0.5 y happy-dom 21.0.3; 30 suites heredadas migradas sin perder sus
  895 llamadas estáticas a assert. Tres casos nuevos con DOM/almacenamiento reales.
- Node 22.23.3: 33 tests en 31 archivos, 19 client (17 archivos), 14 server (14 archivos).
  Las mutaciones de los tres casos nuevos y las pruebas rotas temporales fallan correctamente.
- CI separa servidor y cliente; Pages y release mantienen check. No cambia el build ni producción.
- Ejecuciones remotas, protección de main y despliegue no comprobados: GitHub API devuelve 403.

Próxima tarea: FGX-004, router Hono, manteniendo los contratos existentes.
Plan canónico: docs/reestructuracion.md.
