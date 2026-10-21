# Progreso: Movy

FGX-030 resolvió la extracción en fallback. FGX-031 añade diagnóstico HLS preciso y
comprobación real en experimental/fgx-029-movy, rama elegida por el usuario para su dominio.

El informe del usuario ya acredita un fotograma a 1920 × 800 en la fuente 6. Las primeras
fuentes registran errores de segmento sin HTTP; falta su detalle antes de atribuir la causa.
El laboratorio FGX-031 conserva tipo/detalle HLS, códecs validados, servidor Movy conocido,
HTTP alternativo, bytes observados y búsquedas temporales. No cambia el transporte multimedia.

Prueba Chromium de Movy · Phoenix con conexión firmada: 1920 × 800, avance real y búsqueda
231 → 235,16 s con 101 cuadros presentados. Hubo timeouts/demoras en listas y buffer bajo:
no se acredita estabilidad prolongada, contenido correcto ni todas las variantes.
Las listas de Miami referencian peakpine.top, bloqueado por el proxy del entorno; el dominio
se guardó en el borrador de red y requiere aplicación/publicación para probarlo aquí.

Node 22: npm run check, 232 pruebas en 52 archivos, build y validate correctos.
Detalle y límites: docs/tasks/FGX-031.md. No hay cambios D1 ni de autenticación.
