# Progreso: catálogo y Mi lista

FGX-043 refuerza el marcador: fondo oscuro opaco, silueta más ancha y trazo más
grueso. En móvil conserva el círculo de 32 px con icono de 18 px y área táctil de
44 px; escritorio conserva círculo de 44 px e icono de 20 px.

FGX-041 agrega marcadores sobre las portadas de películas y series. El estado
guardado es rojo con icono blanco relleno; Inicio, búsquedas y otras tarjetas del
catálogo reutilizan el componente. La acción se comparte con la ficha y mantiene
la sincronización de la biblioteca. Guardar no abre la ficha y respeta la sesión.

Validado con pruebas de componente y Chromium a 320, 375 y 1280 px. Las tarjetas
de anime no guardan sus IDs de AniList como si fueran títulos de TMDB.
