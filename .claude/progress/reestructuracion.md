# Progreso: reestructuración

- FGX-006: plan unificado, contratos y validación previa al build de Pages.
- FGX-001: limpieza de adaptadores exclusivos de Cloudflare.
- FGX-002: Prettier/ESLint y formato separado con ignore-revs.
- FGX-003: Vitest con proyectos client/server.
- FGX-004: Hono y entrada única Pages, conservando autenticación y Cast.
- Merge de harness integrado hacia main en 12a6793, sin cambios de archivos.
- FGX-007: Vite 8.3.4 compila HTML/CSS; copia explícita de scripts clásicos y recursos.
  Validación de orden/modo/bytes y referencias HTML/CSS; rollback documentado desde 12a6793.
- 56 tests en 33 archivos (19 cliente y 37 servidor); cinco mutaciones detectadas y restauradas.
  Dist conserva 35 scripts en orden y 42 recursos estáticos; lint/build/validate con Node 22.
- Pages local con D1 de prueba: login/sesión/admin correctos. Chromium a 1280 y 375 px:
  catálogo/ficha y controles del reproductor con fixtures, navegación TV, sin errores JS.
- CI, despliegue remoto, proveedores reales y Cast físico no comprobados.

Próxima tarea: FGX-005, migrar el frontend a módulos y features.
Plan canónico: docs/reestructuracion.md.
