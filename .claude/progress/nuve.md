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

La revisión automática rechazó crear un token temporal Browser Run Write por
falta de autorización explícita. No se creó. Se pidió autorización al usuario.
El script preparado admite NUVE_PROBE_BROWSER_TOKEN separado, sólo bajo el guard
de compilación de la rama y título fijos; no se intenta crear otra credencial sin
respuesta. `npm run check` con Node 22.23.4 pasó después de la limpieza: formato,
lint, 457 pruebas en 81 archivos, build y validate correctos. Pendiente la
comparación real del navegador con credenciales autorizadas. La reproducción y
Cast continúan pendientes.
