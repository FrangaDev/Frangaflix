# Progreso de v1.7.0

- Rama de preparación: `release/v1.7.0`, desde `2d76c3c` de la experimental.
- Revisión independiente de FGX-058–067 contra main local `13c21c9`: sin bloqueantes.
- Paquete, lockfile, changelog y notas preparados para 1.7.0. Novedades desde v1.6.0 documentada
  (`bd6a232`): Movy, inicio/recomendaciones/plataformas, biblioteca, fichas, navegación y episodios.
- `npm run check`: 330 pruebas en 69 archivos, formato, lint, build y validate en verde.
  Chromium con respuestas locales confirma móvil/escritorio/TV, header, episodios, scroll y Anime.
- Git recuperado tras reconectar: main remoto `13c21c9`, experimental `2d76c3c` y última etiqueta
  v1.6.0 (`bd6a232`) confirmados. La API de PRs/releases sigue devolviendo Forbidden.
- Integración publicada por fast-forward verificado (alternativa autorizada en AGENTS.md):
  main y release/v1.7.0 en `3f68b3f`, etiqueta anotada v1.7.0 al mismo commit, confirmado con
  ls-remote. La rama experimental queda en `2d76c3c`. La etiqueta activa el workflow existente.
- Esta actualización posterior solo registra la publicación; no cambia código ni etiqueta.
- Pendiente de comprobar: resultado remoto de CI, release y Pages. El acceso real al proveedor
  de Anime/CORS y la disponibilidad de video no se afirman como comprobados.
