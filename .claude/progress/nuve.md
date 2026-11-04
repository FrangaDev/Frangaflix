# Progreso: Nuve+

Rama `experimental/nuve-plus`, PR borrador #68. FGX-076 incorpora el adaptador
Stremio y FGX-077 lo integra al laboratorio. `NUVE_MANIFEST_URL` está configurado
en Preview y Producción; no se guarda en Git. No se integra ni publica main.
La vista previa es https://experimental-nuve-plus.frangaflix.pages.dev/.

FGX-078 sigue en curso: el usuario confirma fuentes de Ben 10 T1E1, pero no
reproducción en Chrome. El último informe real recibe cero bytes en el navegador
para 0–4095; la inspección interna recibe 64 KiB de MKV, AVC/H.264 y E-AC-3.
El usuario confirmó que ese informe también proviene de un celular con datos
móviles. La entrega de ee07be5 no solucionó el fallo; no se atribuye a la red laboral.
Son rangos distintos: no se considera demostrado el motivo de la diferencia ni
la compatibilidad del archivo completo. NUVE_BUILD_PROBE permanece eliminado.

La nueva revisión materializa cuerpos sin compresión de hasta 64 KiB con longitud
comprobada y transmite archivos grandes por demanda con cancelación y
FixedLengthStream. Lee el primer bloque antes de responder; un cuerpo vacío falla
con 502. El plazo de 50 s deja de cortar descargas iniciadas. No convierte códecs,
no agrega comprobaciones previas ni modifica D1, autenticación o Cast. El informe
del laboratorio ahora indica FGX-078.

workerd local verificó redirección, Hono y rangos de 4 y 128 KiB íntegros, más 502
ante un origen sin bytes. Chromium reprodujo un MKV sintético AVC/E-AC-3 por ese
router firmado: 320 × 180, 14 cuadros y error 0; no acredita audio audible ni el
archivo real. `npm run check` con Node 22.23.4 pasó: 446 pruebas en 80 archivos,
formato, lint, build y validate. ee07be5 está publicado, pasó CI 41852332030 y Pages
completó https://e6b38e05.frangaflix.pages.dev/ con el alias experimental actualizado.
FGX-078.2 compara ambas consultas manuales usando el mismo rango de
4 KiB, y el binario identifica su implementación y bytes leídos en encabezados
controlados. El informe registra esos valores y presencia de cuerpo. No modifica
transporte/códecs ni añade consultas. Pasaron 54 casos específicos y la verificación
de encabezados, bytes y reproducción sintética en workerd/Chromium. `npm run check`
con Node 22.23.4 pasó con 452 pruebas, formato, lint, build y validate. 5dd827f está
publicado y Pages completó https://27f78bc1.frangaflix.pages.dev/ con el alias
actualizado. La CI 41878178956 está en cola al registrar el despliegue. Se pidió
la medición real de FGX-078.2; no se pide otra prueba de red. La reproducción real
y los límites de cuenta/Cast siguen sin acreditarse.
