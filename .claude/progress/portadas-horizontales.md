# Progreso: apariencia y navegación integradas

Rama experimental conservada en `2d76c3c`. Cambios integrados en main por FGX-068,
con etiqueta v1.7.0 en `3f68b3f`; ver `release-v1.7.0.md` para publicación y límites.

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
- FGX-061 aplica header flotante compartido con marca, cinco secciones, lupa y cuenta.
  Búsqueda despliega el formulario/sugerencias existentes; Escape/Atrás cierra sin navegar.
  Inicio y fichas con panorama muestran la imagen detrás; otras vistas reservan espacio.
  Adaptación de dos filas en celular/tablet y objetivos/foco para modo TV.
  Chromium 320–1920 px, modo TV también en 320/1024/1920; búsqueda por teclado, menú de cuenta,
  fichas con/sin imagen, navegación a /watch y regreso. Sin comprobar video real.
  `npm run check`: 314 pruebas en 67 archivos, formato, lint, build y validate en verde.
- FGX-062 elimina el tipo flotante y el Volver rectangular de la ficha: tipo junto a año/puntuación
  y flecha circular accesible. Panorama extendido hasta Mi lista mediante observación del resumen,
  sin desplazar póster ni acciones y con degradado más oscuro para conservar legibilidad.
  Chromium 320–1920 px y modo TV: altura dinámica, sinopsis larga, controles y /watch.
  `npm run check`: 315 pruebas en 67 archivos, formato, lint, build y validate en verde.
- FGX-063 transforma la barra en búsqueda sobre la navegación: lupa desplazada a izquierda,
  X y revelado de 580 ms/cierre de 160 ms. Sin librerías nuevas; cancelación segura, controles
  tapados inertes y alternativa inmediata con movimiento reducido. Sugerencias del ancho del campo.
  Chromium 320–1920 px, TV, teclado, reapertura y preferencia de movimiento verificados.
  `npm run check`: 317 pruebas en 67 archivos, formato, lint, build y validate en verde.
- FGX-064 agrupa las cinco secciones, lupa y cuenta en una barra inferior solo hasta 760 px,
  excluyendo modo TV. Fondo #181818f7 (~97 %), iconos con nombres accesibles y contador conservado.
  Buscador reemplaza la barra; sugerencias y cuenta aparecen arriba. Área segura y espacio inferior
  protegen las últimas acciones. VisualViewport mantiene la búsqueda sobre el teclado.
  Chromium 320–760 px, teclado simulado, cuenta, navegación y footer; 800/1920 y TV conservados.
  `npm run check`: 318 pruebas en 67 archivos, formato, lint, build y validate en verde.
- FGX-065 adapta episodios al estilo de Movy: caja con scroll propio, fondo #181818,
  tarjetas horizontales con flechas, selector de temporada, orden por fecha y búsqueda entre
  todas las temporadas por título/número/código. Sin otra consulta ni cambios al siguiente episodio.
  Preserva vistos, futuros, paginado y recuperación de errores. Celular deja espacio al dock.
  Chromium 320–1920 px y TV: scroll contenido, carga de más, búsqueda global, vistos y ruta de
  reproducción del capítulo correcto. `npm run check`: 322 pruebas en 68 archivos, formato,
  lint, build y validate en verde.
- FGX-066 reinicia inmediatamente el scroll al tocar cualquiera de las cinco secciones,
  también al repetir la activa o salir de una ficha. Chromium 375/1920 px con CSS suave
  y `npm run check` (322 pruebas, formato, lint, build y validate) en verde.
- FGX-067 recupera Anime mediante carga propia de series y películas de animación japonesa
  con IDs TMDB, independiente de las colecciones ausentes de home. Incluye carga/error/reintento,
  caché pública y respaldo de navegador ante 502. Chromium 375/1920 con respuestas locales:
  Mi lista y ficha nativa correctas. `npm run check`: 330 pruebas en 69 archivos, formato,
  lint, build y validate en verde. La conexión real al proveedor quedó bloqueada por el proxy
  del entorno; requiere confirmar disponibilidad en el deployment.
- Main incluye FGX-058 a FGX-067 desde la integración FGX-068; la rama experimental se conserva.
- Pendiente: evaluar la selección adicional de imágenes horizontales con título observada en
  Movy (`getCardBackdrop`, galería de imágenes con preferencia de idioma). Las recomendaciones
  de esta rama siguen usando los pósters verticales actuales; no se implementó ese experimento.
- El acceso real a imágenes/fuentes de terceros continúa sin verificarse desde el entorno;
  la comprobación local usa metadatos guardados e imágenes de prueba.
