# Progreso: reproducción

FGX-010 corrige el proxy usado por los extractores: API/proxy sustituye a spatula, que respondió
404/error 1042. Cast y descargas conservan el transporte, referentes, rangos y autorización.

- Check con Node 22: 100 pruebas/35 archivos, formato, lint, build y validate en verde.
- Cuatro mutaciones detectadas y restauradas.
- Chromium a 1280/375 px: reproducción HLS real de medio sintético con extractor real y respuestas
  simuladas, sin errores JS. Las descargas de FGX-009 siguen presentes.
- Miner y Valkyrie entregaron listas reales 200 por API/proxy; CORS y rango de inicialización 206.
- Headhunter sigue sujeto a un 403 externo en el medio; no se garantiza cada fuente o título.

Falta confirmar el despliegue de Pages, la reproducción en la sesión real del usuario y Cast físico.
