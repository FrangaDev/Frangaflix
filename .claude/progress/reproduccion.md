# Progreso: reproducción

FGX-012 permite iniciar reproducción con la primera fuente utilizable de la API o el extractor
alternativo y conserva las referencias HLS dentro de Pages. La suite de 102 pruebas, lint, build
y validate están en verde con Node 22.16.0. La disponibilidad real de los medios sigue dependiendo
de los proveedores; falta comprobar el despliegue y la reproducción desde la red del usuario.

FGX-013 tiene diagnóstico y diseño registrados: transporte en capas directo → Pages firmado →
proxy de FrameXTV, interruptor para desactivar FrameXTV, consulta de hasta 3 proveedores y
medición sin URLs. Están escritas la spec `docs/test-specs/fuentes-rendimiento.md` y
`tests/client/sources-performance.test.js` (6 casos vigentes y 4 `it.fails`). La implementación
espera la orden del usuario.
