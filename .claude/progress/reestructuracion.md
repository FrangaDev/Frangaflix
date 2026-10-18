# Progreso: reestructuración

- FGX-006: plan unificado, contratos, CI de base y build de Pages protegido.
- FGX-001: limpieza de adaptadores y pruebas exclusivas de Cloudflare.
- FGX-002: Prettier y ESLint con versiones fijas; formato en commit independiente f1c04d2,
  excluido de blame. Hallazgos resueltos preservando las recuperaciones opcionales.
- Node 22.23.3: 30 archivos de prueba pasaron, sin fallos ni omitidos; formato, lint, build y validate correctos.
- Pages local aislado: login visible sin errores en Chromium en inicio, ficha y reproductor;
  proveedores sin sesión 401 y Cast OPTIONS 204. Preview y despliegue remotos no comprobados.
- Configuración de protección de main y ejecuciones remotas de Actions pendientes de confirmar.
- FGX-003, FGX-004, FGX-007 y FGX-005 siguen pendientes, en ese orden.

Próxima tarea: FGX-003, migrar y ampliar la suite con Vitest.
Plan canónico: docs/reestructuracion.md.
