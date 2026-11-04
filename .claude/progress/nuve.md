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
Se pidió al usuario inspeccionar la fuente real de Ben 10 y copiar el diagnóstico.
Reproducción, límites de cuenta y Cast siguen pendientes.
