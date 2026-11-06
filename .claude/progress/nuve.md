# Progreso: Nuve+

Rama `experimental/nuve-plus`, PR borrador #68. No integrar ni publicar main.
La vista previa sigue en https://experimental-nuve-plus.frangaflix.pages.dev/.
`NUVE_MANIFEST_URL` permanece como secreto; nunca se guarda en Git.

El usuario sigue sin reproducción. Su informe FGX-078.2 confirmó 4096 bytes leídos
por la respuesta firmada y cero inspeccionados en el navegador; también probó
con datos móviles. No se atribuye el fallo a la red laboral.

Con autorización explícita se creó un token Browser Run Write temporal y separado
sólo en Preview. El navegador remoto recibió los 4096 bytes reales. 136c589 dio
imagen de la URL final a 1920 × 1080, 12 cuadros y error 0; ba9b5d6 dio imagen del
enlace inicial a 1920 × 1080, siete cuadros y error 0. La URL final no arrancó en
ocho segundos en esa segunda ejecución, sin error explícito. No se acredita un
problema de redirección ni sonido: ambas pruebas estaban silenciadas y el navegador
no declaró soporte de E-AC-3. El token fue revocado y ambos secretos temporales
eliminados; se conservaron los de Nuve+ y Movy y producción permanece intacta.

FGX-078.3 mantiene la reproducción al inspeccionar y conserva la conexión;
Nuve+ tiene 45 segundos de arranque por conexión. c4cc69a pasó 461 pruebas y CI,
está en Pages. El usuario envió un nuevo informe FGX-078.3: sigue sin metadatos
ni cuadros y la inspección directa recibe 206 con cero bytes. No se interpreta
la última marca de evento como duración total de su espera. Se consultó cuál
es el dispositivo del último informe; la respuesta sigue pendiente.

FGX-078.4 agrega conteo/fin de lectura y Response.ok, decide leer por HTTP 2xx y
contrasta Fetch vacío mediante una única petición XHR manual limitada a 4 KiB y
seis segundos. Copiar toma el estado actual del video y el tiempo transcurrido
sin depender de nuevos eventos; Detener conserva la instantánea antes del reset.
No cambia la selección de fuentes ni la reproducción normal. Pasaron 37 pruebas
específicas. Chromium pasó a 1280 y 375 px: reproducción continua, copia actual
y comparación XHR positiva de 4096 bytes ante Fetch vacío simulado. El control
completo con Node 22.23.4 pasó formato, lint, 471 pruebas en 82 archivos, build
y validate. a16c694 está publicado en https://101f4387.frangaflix.pages.dev/;
Pages completó el despliegue y actualizó el alias experimental. CI 42211906053
pasó todos sus pasos.
La reproducción real con imagen y sonido sigue sin confirmar.
