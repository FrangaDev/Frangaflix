# Progreso: Movy

FGX-030 resolvió la extracción en fallback. FGX-031 añadió diagnóstico HLS preciso y
comprobación real en experimental/fgx-029-movy, rama elegida por el usuario para su dominio.

El informe del usuario acreditó un fotograma a 1920 × 800 en la fuente 6. Las primeras
fuentes registraron `fragParsingError` sin HTTP; el origen y la red pueden variar.
El laboratorio FGX-031 conserva tipo/detalle HLS, códecs validados, servidor Movy conocido,
HTTP alternativo, bytes observados y búsquedas temporales. No cambia el transporte multimedia.

Prueba Chromium de Movy · Phoenix con conexión firmada: 1920 × 800, avance real y búsqueda
231 → 235,16 s con 101 cuadros presentados. Hubo timeouts/demoras en listas y buffer bajo:
no se acredita estabilidad prolongada, contenido correcto ni todas las variantes.
Las listas de Miami referencian peakpine.top. El proxy del entorno lo bloqueó al inicio;
en la prueba reciente ya entregó fragmentos válidos.

FGX-033 verificó que Miami 2160p reproduce a 3840 × 1600 en Chromium: con el búfer
general apareció `bufferFullError`; con el límite UHD presentó 844 cuadros durante
35 segundos sin ese error. La lista grande de Phoenix dejó de repetir timeouts al
extender su plazo y el nivel 1080p avanzó 31 segundos a 1920 × 800. La conexión
directa de Atlanta recibe 403 sin las cabeceras de Movy y 200 con ellas; se omite
en los CDNs firmados conocidos. La lentitud de Atlanta y la entrega desde Pages
siguen sin estar garantizadas. Detalle: docs/tasks/FGX-033.md.
