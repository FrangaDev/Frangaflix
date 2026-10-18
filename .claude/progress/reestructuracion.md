# Progreso: reestructuración

FGX-001 a FGX-007 implementadas, incluida FGX-005 en la rama fgx-005-modulos.

- Backend en src/server con entrada única Hono/Pages; contratos y datos conservados.
- Frontend modular en src/client; main compone APIs públicas sin globals de aplicación.
- CSS separado conservando selectores, declaraciones y orden. Recursos originales en public.
- Tests directos con DOM real: 58 pruebas en 34 archivos, frente a 56; 895 aserciones heredadas.
- Node 22: formato, lint, tests, build y validate en verde. Entrada modular, chunks y ocho
  recursos públicos verificados. Tres mutaciones detectadas y restauradas.
- Pages local con D1 de prueba: login/sesión/admin, métodos y preflight correctos. Chromium a
  1280/375 px: catálogo, ficha, temporadas/vistos, subtítulos locales, cambio rápido de fuente,
  continuidad a 122 s, búsqueda desde watch, admin y navegación TV sin errores JS. Medios simulados.
- Sin migraciones ni cambios de configuración de producción.

Falta comprobar externamente Actions, despliegue Pages, Cast físico y disponibilidad real de
proveedores. El acceso API de GitHub no estaba autorizado; publicación mediante fast-forward
según AGENTS.md, con resultado registrado en FGX-005.
