# Progreso: Movy

FGX-029 implementada en experimental/fgx-029-movy; extracción real comprobada, reproducción bloqueada.

Movy figura en el selector y consulta desde Pages los 18 servidores del protocolo público,
sin embed ni FrameXTV. Conserva calidades/idiomas y usa el pase firmado existente, con directa
como respaldo. Cuatro consultas simultáneas, siete segundos por servidor, cuarenta en total,
renovación concurrente de seed y conservación de fuentes parciales.

Node 22: npm run check, 218 pruebas, build y validate. Worker Pages compilado.
Se leyeron las fichas reales de Matrix/Breaking Bad y el bundle de reproducción.
La API ya respondió: el extractor obtuvo 20 fuentes y 59 subtítulos de Matrix, incluidas
etiquetas 2160p. Chromium mostró 22 fuentes en otra consulta, pero no reprodujo: 72 segundos
de observación, tiempo 0, readyState 0 y cero fotogramas. El banco HTTPS usó frontend y handlers
reales con proxy; solo se suministró la ficha de catálogo. Wrangler local seguía respondiendo 502.
Los cinco hosts de video observados fallaron con CONNECT 403, incluido moon.zenoak.top.
Se guardaron esos destinos concretos en el borrador de red. Falta aplicarlo/publicarlo y repetir
la reproducción; no hay evidencia de video decodificado. Sin merge ni publicación de producción.
Detalle: docs/tasks/FGX-029.md.
