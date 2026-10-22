# Progreso: rama posterior a la integración de apariencia

Rama `experimental/fgx-058-portadas-horizontales`, basada en main `13c21c9`.

- FGX-060 aumenta moderadamente el destacado de escritorio tras la compactación de FGX-058:
  referencia de 54svh entre 380 y 680 px. A 1920×1080 pasa de 475 a 583 px, a 1440×900
  de 420 a 486 px. El comienzo del catálogo continúa visible y el celular conserva su altura.
- Chromium 375–2560 px, comparación contra FGX-058 y validación de títulos largos, controles
  y transición. `npm run check`: 311 pruebas en 66 archivos, formato, lint, build y validate.
- FGX-059 agrega a la ficha un panorama superior con degradado, conservando el póster vertical,
  información y acciones. Usa `media.backdrop`, sin otra consulta de metadatos. Ausencia/error
  conserva el diseño habitual; reproducción directa/cine omiten el panorama.
- Chromium 320–1920 px: ancho completo sin desbordamiento, póster conservado, Mi lista y cine.
  Tres pruebas nuevas cubren carga, error/cambio de ficha y reproducción directa.
  `npm run check` con Node 22: 311 pruebas en 66 archivos, formato, lint, build y validate en verde.
- Main conserva FGX-057; los ajustes FGX-058, FGX-059 y FGX-060 quedan solo en esta rama.
- Pendiente: evaluar la selección adicional de imágenes horizontales con título observada en
  Movy (`getCardBackdrop`, galería de imágenes con preferencia de idioma). Las recomendaciones
  de esta rama siguen usando los pósters verticales actuales; no se implementó ese experimento.
- El acceso real a imágenes/fuentes de terceros continúa sin verificarse desde el entorno;
  la comprobación local usa metadatos guardados e imágenes de prueba.
