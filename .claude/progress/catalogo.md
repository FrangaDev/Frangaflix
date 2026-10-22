# Progreso: catálogo y Mi lista

FGX-042 reduce el marcador sólo hasta 560 px: círculo de 32 px, icono de 16 px y
área táctil transparente de 44 px. El escritorio conserva el tamaño anterior.

FGX-041 agrega marcadores sobre las portadas de películas y series. El estado
guardado es rojo con icono blanco relleno; Inicio, búsquedas y otras tarjetas del
catálogo reutilizan el componente. La acción se comparte con la ficha y mantiene
la sincronización de la biblioteca. Guardar no abre la ficha y respeta la sesión.

Validado con pruebas de componente y Chromium a 320, 375 y 1280 px. Las tarjetas
de anime no guardan sus IDs de AniList como si fueran títulos de TMDB.
