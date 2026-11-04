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
La compatibilidad con el manifest real, reproducción y límites de cuenta sigue
pendiente de una prueba autenticada con Nuve+.
