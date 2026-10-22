# Progreso: rama posterior a la integración de apariencia

Rama `experimental/fgx-058-portadas-horizontales`, basada en main `13c21c9`.

- FGX-058 compacta el destacado de escritorio por pedido del usuario antes de otra integración.
  A 1920×1080 pasa de 860 a 475 px y permite ver parte de las recomendaciones. Celular conserva
  su composición; ancho completo, tipografías, controles y animaciones se mantienen.
- Chromium 375–2560 px, comparación contra el CSS de main y validación de títulos largos,
  controles y transición. `npm run check`: 308 pruebas en 65 archivos, lint, build y validate.
- Main conserva FGX-057; el ajuste FGX-058 queda solo en esta rama para revisión del usuario.
- Pendiente: evaluar la selección adicional de imágenes horizontales con título observada en
  Movy (`getCardBackdrop`, galería de imágenes con preferencia de idioma). Las recomendaciones
  de esta rama siguen usando los pósters verticales actuales; no se implementó ese experimento.
- El acceso real a imágenes/fuentes de terceros continúa sin verificarse desde el entorno;
  la comprobación local usa metadatos guardados e imágenes de prueba.
