# Progreso: fichas y avisos de series

FGX-040 agrupa avisos por serie y temporada: cantidad, rangos o números separados,
último estreno y apertura desde el primer pendiente. Borrar descarta los capítulos
del grupo, permitiendo avisar estrenos posteriores. El desplegable cuenta avisos
y capítulos; Mi lista cuenta grupos. Se conservan los descartes previos.

FGX-039 retira el aviso «Guardada en este navegador» de Mi lista y unifica las cajas
de filtros/capítulos. Ambas usan el mismo estilo y la tipografía de la etiqueta del
catálogo. Verificado con Chromium a 320, 375 y 1280 px.

FGX-038 agrega el selector Todos/Películas/Series en Mi lista, compatible con la
búsqueda y filtros existentes. No modifica guardados ni filtra otras secciones.

FGX-037 convierte los capítulos recientes de Inicio/Mi lista en un desplegable
con contador, descarte individual y restauración de avisos. Los descartes persisten
localmente por usuario sin modificar vistos ni historial. Chromium local verificó
teclado y presentación a 320, 375 y 1280 px. No hay sincronización de descartes
entre dispositivos ni dominios.

FGX-035 elimina esperas de candidatas ajenas una vez confirmado el ID TMDB,
paraleliza Cinemeta/TVmaze para IMDb conocido y evita repetir un lookup fallido.
Reparto y sugerencias se muestran sin esperar episodios. Se conserva la numeración
verificada, el bloqueo de Reproducir y la cancelación al cambiar de ficha.

Las pruebas controladas cubren las esperas evitadas; falta comparar tiempos de
primera carga en la conexión del usuario. Spec: docs/specs/series-y-fichas.md.
