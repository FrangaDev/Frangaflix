# Progreso: reestructuración

- FGX-006: plan unificado, contratos, CI de base y build de Pages protegido.
- FGX-001: adaptadores Netlify retirados; scripts y pruebas migrados a Cloudflare; resueltos los
  tres tests históricos conservando casos vigentes. Descubrimiento automático con node --test.
- Node 22.23.3: 30 archivos de prueba, 30 pasaron, sin fallos ni omitidos; build y validate correctos.
- Wrangler local aislado: deep links 200, proveedores sin sesión 401 y Cast OPTIONS 204.
  Chromium carga login sin errores JavaScript. Preview remota no comprobada.
- Configuración de protección de main y ejecuciones remotas de Actions pendientes de confirmar.
- FGX-002, FGX-003, FGX-004, FGX-007 y FGX-005 siguen pendientes, en ese orden.

Próxima tarea: FGX-002, formato y lint, en commits separados de cambios funcionales.
Plan canónico: docs/reestructuracion.md.
