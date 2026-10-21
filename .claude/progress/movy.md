# Progreso: Movy

FGX-030 corrige la ausencia de fuentes en modo fallback en experimental/fgx-029-movy.

El modo fallback antes forzaba Pages y no ejecutaba el respaldo del navegador para Movy.
Ahora comparte motor de extracción, consulta por ID sin depender del HTML de Movy y usa el
navegador si Pages falla. Los HLS de los tres CDNs conocidos reciben pase de sesión mediante
attach, sin ampliar hosts. El laboratorio FGX-030 conserva HTTP y códigos controlados.

Con el ID informado por el usuario (969681), Chromium obtuvo 27 fuentes reales mediante CORS
pese a un 502 provocado en Pages, con firma disponible y sin excepciones JavaScript. Sesión
administradora sintética sólo en el banco local. No se acreditan fotogramas ni reproducción.

Node 22: npm run check con 227 pruebas, build y validate. Worker Pages compilado.
El usuario seleccionó esta rama para el dominio habitual; falta verificar el despliegue público.
Su informe anterior no contiene el HTTP y este entorno no puede abrir frangaflix.pages.dev.
El diagnóstico nuevo permite distinguir un rechazo de la API si continúa. Sin cambios D1.
Detalle: docs/tasks/FGX-030.md.
