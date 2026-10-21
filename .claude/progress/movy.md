# Progreso: Movy

FGX-029 en curso en `experimental/fgx-029-movy`, desde `bd6a232`.

El objetivo es integrar todas las fuentes de alta calidad de `www.movy.sx/es` al reproductor
propio, sin embed. Miner ya usa un referente `movy.bz`; no se ha comprobado relación con `.sx`.
El proxy del entorno rechaza `www.movy.sx` con CONNECT 403. Se guardaron los dominios
`www.movy.sx` y `movy.sx` en el borrador de red; falta aplicar esa configuración al runtime.

Pendiente: investigar el protocolo real y sus CDNs, integrar fuentes de películas/series,
agregar pruebas y comprobar reproducción. No hay cambios funcionales ni una fuente nueva
disponible en la interfaz. El pedido y la evidencia están en `docs/tasks/FGX-029.md`.
