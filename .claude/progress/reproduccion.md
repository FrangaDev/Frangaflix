# Progreso: reproducción

FGX-019 corrige la consulta y recuperación general, sobre el trabajo de FGX-018.

- Automático no agota proveedores por iniciarlos: cancela pendientes y permite reconsultarlos.
- Miner/Valkyrie entregan ciudades por etapas; las fuentes y subtítulos tardíos quedan ligados a
  la búsqueda/proveedor. No muestran carga sobre una reproducción activa.
- La conexión que reprodujo se prioriza para el mismo proveedor/origen durante esa sesión.
- Máxima calidad prueba fuentes superiores tardías sin perder el minuto ni el respaldo funcional;
  respeta idioma, elección manual, pausa y Cast. Equilibrado sólo agrega alternativas.
- Bytes nuevos renuevan los plazos iniciales de 8/15 s, con techo de 45 s por capa. Eventos viejos,
  sin datos o repetidos no lo renuevan. La consulta conserva el techo de 60 s.
- Backrooms: primer segmento UHD 12,5 MB; handler de Pages y FFmpeg confirmaron cuadro
  3840×2080 H.264/AAC. No es una prueba del navegador del usuario ni de Cast físico.
- D1 remoto: app_settings no existe, así que el respaldo FrameXTV usa activado por defecto.
  No se modificó configuración ni datos de producción.

Validación: Node 22, check completo en verde, 168 pruebas/42 archivos. Veintiuna mutaciones
controladas detectadas y restauradas. Integración y despliegue se verifican en el PR de FGX-019.
La disponibilidad permanente de terceros no se puede garantizar. Detalle y mediciones en docs/tasks/FGX-019.md.
