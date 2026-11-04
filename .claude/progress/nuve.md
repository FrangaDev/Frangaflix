# Progreso: Nuve+

FGX-076 implementa el adaptador Stremio en `experimental/nuve-plus`. El secreto
`NUVE_MANIFEST_URL` se configura por entorno directamente en Pages; el enlace
privado no se guarda en Git. Se reutilizan el reproductor propio, la identificación
de títulos y la firma de medios existentes.

`npm run check` pasó con Node 22.23.4: formato, lint, 405 pruebas en 75 archivos,
build y validate. Las pruebas del adaptador y cliente usan respuestas sintéticas.
Cloudflare confirma el secreto tanto en Preview como en Producción. La rama está
publicada y tiene el PR experimental #68. Pages completó el despliegue de 5dab16f
con estado success y el secreto incluido:
https://experimental-nuve-plus.frangaflix.pages.dev/.
No se modifica ni publica main.
El usuario confirmó que Nuve+ entrega fuentes de Ben 10 T1E1, pero Chrome en su PC
informa formato no compatible. Todavía no se confirmó contenedor ni códec reales.
FGX-077 incorpora Nuve+ al laboratorio, IMDb opcional e inspección manual de formato;
`npm run check` pasó con 415 pruebas en 77 archivos, build y validate. Chromium local
verificó el flujo con fixtures a 1280 y 375 px. 90c19a9 está publicado; la CI
41831159746 pasó y Pages desplegó la corrección en
https://7ba38469.frangaflix.pages.dev/ con el secreto de Preview incluido.
FGX-078 confirmó que la fuente de Ben 10 T1E1 responde 307 hacia otro origen y luego
206 con 4096 bytes de un MKV. 32dc493 corrige la conexión firmada con pases limitados
a la URL exacta y hasta tres saltos validados; prioriza esa capa en Nuve+.
`npm run check`: 430 pruebas en 79 archivos, formato/lint/build/validate correctos.
CI 41835038036 correcta y preview desplegada en https://79d1e065.frangaflix.pages.dev/.
La prueba del handler firmado recibió bytes reales del MKV; los primeros 4096 bytes
no contenían IDs de códec reconocidos. Se retiró NUVE_BUILD_PROBE de Preview y se
conservó el manifest privado. Pendiente la confirmación del usuario en Chrome tras
recargar y volver a consultar fuentes para renovar el pase. Límites de cuenta y
Cast siguen pendientes.

El último informe del usuario sigue con 206 y cero bytes en la conexión firmada.
Se está probando entrega de rangos sin compresión y conservación de longitud,
además de una inspección manual interna en la Function para comparar recepción
servidor/navegador. `npm run check` pasó con 434 pruebas en 79 archivos, formato,
lint, build y validate correctos. ed02e78 está desplegado en
https://4b086442.frangaflix.pages.dev/ y pasó CI 41838126503. Chromium local verificó
la comparación con fixtures a 1280 y 375 px. Se pidió al usuario el nuevo informe
con el bloque servidor. No se atribuye todavía el fallo a códecs.
