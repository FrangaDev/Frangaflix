# Progreso: Nuve+

Rama `experimental/nuve-plus`, PR borrador #68. No integrar ni publicar main.
Nuve+ y el laboratorio están disponibles en
https://experimental-nuve-plus.frangaflix.pages.dev/.
`NUVE_MANIFEST_URL` permanece en los secretos de Pages; no se guarda en Git.

FGX-078 sigue sin resolver la reproducción. El informe real FGX-078.2 confirma
4096 bytes leídos por la misma respuesta binaria firmada y cero inspeccionados en
el navegador. La inspección JSON independiente recibe el mismo rango de 4096 bytes
MKV. También se probó desde un celular con datos móviles; no se atribuye a la red
laboral. Se conocen video AVC/H.264 y audio E-AC-3 por la inspección anterior de
64 KiB. No se acredita compatibilidad del archivo completo.

El transporte sigue con pases exactos, tres redirecciones validadas, materialización
de rangos pequeños y streaming de archivos grandes con cancelación. No se agregan
comprobaciones previas ni se modifican cuentas, D1 o Cast.

La prueba sintética c316dce se ejecutó en Pages real mediante Browser Rendering:
las cinco variantes de HTTP, MIME y codificación entregaron íntegros 4096 bytes.
La función pública temporal fue retirada del código después de esa medición. La prueba real de
60ac8c6 recibió MKV y 4096 bytes desde compilación y handler firmado, pero Browser
Rendering devolvió HTTP 401 al usar el token existente de Preview.
NUVE_BUILD_PROBE se eliminó nuevamente; se conservaron los secretos existentes.

El usuario autorizó el token temporal Browser Run Write por una hora, guardado
sólo en Preview y con revocación al terminar. Se creó y configuró en el secreto
separado NUVE_PROBE_BROWSER_TOKEN, sin reemplazar el de Movy. La prueba
NUVE_BUILD_PROBE=ben10-browser está activa para una compilación nueva del mismo
commit 1f43c57 en experimental/nuve-plus: el navegador recibió 206, 4096 bytes MKV
y una lectura CORS correcta. Se prepara una reproducción silenciada de ocho
segundos para comprobar el arranque del mismo archivo. `npm run check` pasó con
457 pruebas, formato, lint, build y validate. Pendientes medir el arranque, revocar
el token y eliminar ambos secretos temporales; producción permanece intacta.
La reproducción real y Cast siguen pendientes.
