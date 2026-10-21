# Progreso: Movy

FGX-029 implementada en experimental/fgx-029-movy; comprobación real pendiente.

Movy figura en el selector y consulta desde Pages los 18 servidores del protocolo público,
sin embed ni FrameXTV. Conserva calidades/idiomas y usa el pase firmado existente, con directa
como respaldo. Cuatro consultas simultáneas, siete segundos por servidor, cuarenta en total,
renovación concurrente de seed y conservación de fuentes parciales.

Node 22: npm run check, 218 pruebas, build y validate. Worker Pages compilado.
Se leyeron las fichas reales de Matrix/Breaking Bad y el bundle de reproducción.
api.wecollege.net sigue bloqueada con CONNECT 403; Pages local responde 502 al consultar Movy.
Falta comprobar fuentes y reproducción real. La red necesaria se guardó en el borrador del
entorno sin acreditar aplicación al runtime. Sin merge a main ni publicación de producción.
Detalle: docs/tasks/FGX-029.md.
