# Progreso de v1.7.0

- Rama de preparación: `release/v1.7.0`, desde `2d76c3c` de la experimental.
- Revisión independiente de FGX-058–067 contra main local `13c21c9`: sin bloqueantes.
- Paquete, lockfile, changelog y notas preparados para 1.7.0. Novedades desde v1.6.0 documentada
  (`bd6a232`): Movy, inicio/recomendaciones/plataformas, biblioteca, fichas, navegación y episodios.
- `npm run check`: 330 pruebas en 69 archivos, formato, lint, build y validate en verde.
  Chromium con respuestas locales confirma móvil/escritorio/TV, header, episodios, scroll y Anime.
- Git recuperado tras reconectar: main remoto `13c21c9`, experimental `2d76c3c` y última etiqueta
  v1.6.0 (`bd6a232`) confirmados. La API de PRs/releases sigue devolviendo Forbidden.
- Publicación prevista por fast-forward verificado (alternativa autorizada en AGENTS.md),
  con etiqueta v1.7.0 para activar el workflow de release existente. Conservar la experimental.
- Pendiente de comprobar: resultado remoto de CI, release y Pages. El acceso real al proveedor
  de Anime/CORS y la disponibilidad de video no se afirman como comprobados.
