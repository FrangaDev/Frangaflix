# Progreso: reestructuración

- FGX-006: plan unificado, contratos y validación previa al build de Pages.
- FGX-001: limpieza de adaptadores y pruebas exclusivas de Cloudflare.
- FGX-002: Prettier/ESLint y formato separado con ignore-revs.
- FGX-003: Vitest con proyectos client/server y 33 tests de base.
- FGX-004: Hono 4.13.13 en server/app.js, entrada única Pages y handlers sin cambios.
  Se conserva autenticación de proveedores, login público y Cast con pases sin cookie.
- Suite: 49 tests en 32 archivos (19 client, 30 server), más build, lint y validación con Node 22.
- Seis mutaciones detectadas y restauradas: auth, flag, Cast, 404, errores y bindings.
- Pages local: login/sesión/admin 200, proveedores sin cookie 401, Cast OPTIONS 204 y 404 JSON.
  Chromium muestra login sin errores en inicio, ficha y reproductor, escritorio y celular.
- CI, despliegue remoto y Cast físico no comprobados; API de GitHub devuelve 403.

Próxima tarea: FGX-007, Vite conservando los scripts clásicos.
Plan canónico: docs/reestructuracion.md.
