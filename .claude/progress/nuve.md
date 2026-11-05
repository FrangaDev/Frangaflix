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

FGX-078.3 corrige que Inspeccionar formato detenía el video y restablecía la primera
conexión. Ahora mantiene reproducción y selección; Detener cancela también la
inspección y permite repetirla. Nuve+ tiene 45 segundos de arranque por conexión,
sin demorar los errores explícitos. No se agregan comprobaciones previas ni cambios
de autenticación, D1 o Cast. Pasaron 59 pruebas específicas y el control completo
con 461 pruebas, formato, lint, build y validate. Chromium verificó a 1280 px y
375 px que inspeccionar conserva video activo, avance y conexión; los informes
siguen omitiendo campos privados. La primera suite concurrente tuvo tres timeouts;
la repetición aislada pasó sin modificar límites. c4cc69a está publicado, pasó
CI 42084941723 y Pages completó https://2f3fec32.frangaflix.pages.dev/ con el alias
experimental actualizado. Se pidió al usuario probar el video silenciado; falta
esa respuesta y la confirmación real de imagen y sonido en FGX-078.3.
