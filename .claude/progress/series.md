# Progreso: fichas de series

FGX-035 elimina esperas de candidatas ajenas una vez confirmado el ID TMDB,
paraleliza Cinemeta/TVmaze para IMDb conocido y evita repetir un lookup fallido.
Reparto y sugerencias se muestran sin esperar episodios. Se conserva la numeración
verificada, el bloqueo de Reproducir y la cancelación al cambiar de ficha.

Las pruebas controladas cubren las esperas evitadas; falta comparar tiempos de
primera carga en la conexión del usuario. Spec: docs/specs/series-y-fichas.md.
