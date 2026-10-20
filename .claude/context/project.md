# Proyecto

## Qué es

Frangaflix es una sala personal de películas y series: catálogo, fichas, temporadas y un reproductor
propio con subtítulos, Cast, modo TV y sincronización de la lista y el progreso entre dispositivos.
Lo usan el propietario (`fran`) y un grupo chico de cuentas que él mismo crea. No hay registro
público.

## Dónde corre

- **Producción:** Cloudflare Pages, `https://frangaflix.pages.dev`, desplegado desde `main`.
  Las ramas generan previews.
- **Base de datos:** Cloudflare D1, base `frangaflix-users`, binding `DB` (`wrangler.jsonc`).
- **Plataforma:** los adaptadores anteriores fueron retirados en FGX-001; solo se despliega en Pages.
- Todo debe seguir dentro del plan gratuito de Cloudflare.

## Servicios externos

| Servicio                   | Para qué                                           | Cómo se accede                                                          |
| -------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------- |
| FrameXTV                   | Catálogo, búsqueda, proveedores y fuentes de video | `/api/frame/*` (proxy propio, la red del usuario bloquea el dominio)    |
| OpenSubtitles (Stremio v3) | Búsqueda de subtítulos                             | `/api/opensubtitles/*`                                                  |
| Subtitle Cat               | Subtítulos descargables                            | `/api/subtitlecat/*`                                                    |
| Cinemeta / Stremio         | Identificación y fichas                            | Directo desde el navegador                                              |
| TVmaze                     | Temporadas, episodios y miniaturas                 | Directo desde el navegador                                              |
| Extractores alternativos   | Fuentes de video y resolución de enlaces           | Desde el navegador: Videasy, Movy, Cinejoy, Wing, Vidlink y enc-dec.app |
| Wikidata                   | Colecciones de películas para sagas                | Directo desde el navegador                                              |
| Google Cast                | Envío al receptor                                  | SDK externo de Google y `/api/cast/*`                                   |
| hls.js                     | Reproducción HLS                                   | Vendorizado en `public/vendor/`                                         |

La disponibilidad de video depende de terceros: que un título esté en el catálogo no garantiza que
tenga fuentes.

## Límites del plan gratuito

- Pages Functions: 100.000 requests por día. Cada segmento HLS que pasa por `/api/frame/media`
  cuenta como uno y además valida la sesión en D1.
- D1: 5 millones de filas leídas y 100.000 escritas por día.

Una película de 2 h con segmentos de 6 s son unos 1.200 requests. Cualquier cambio que agregue
requests por segmento tiene que justificarlo.

## Decisiones del usuario

Las decisiones vigentes (prioridad de audio, fuentes sin filtros previos, cuentas sin registro,
idioma de los commits, qué no guardar en Git) están en `AGENTS.md`. No se repiten acá.

## Estado actual

- Versión 1.5.0 (`CHANGELOG.md`, `docs/releases/`).
- Reestructuración completada (FGX-001 a FGX-007; plan canónico en `docs/reestructuracion.md`).
  FGX-008 a FGX-012 también están hechas.
- FGX-013 a FGX-016 están implementadas. FGX-016 agrega la prioridad local acotada por demora
  de consultas con fuentes (`docs/tasks/FGX-016.md`) y ya está integrada mediante el PR #14
  (`fe26c60`, también confirmado como punta remota de `main`).
- FGX-016 se validó en producción desde la red del usuario con una película y un episodio; está
  integrada en el repositorio. La migración `0003` y las dos cuentas administradoras nuevas
  siguen sin confirmación remota en el registro de FGX-014.
- TODO: confirmar en producción la migración `0003` y las cuentas de FGX-014; la configuración
  versionada no prueba el estado de D1 ni la existencia de usuarios.

- FGX-019: consulta incremental, recuperación sin descartar proveedores pendientes y selección de
  mayor calidad con plazos ligados a progreso real. Ver docs/tasks/FGX-019.md para mediciones y
  límites de la validación; la disponibilidad de terceros sigue siendo externa al proyecto.

- FGX-020 incorpora recuperación de Miner/Valkyrie/Barbarian desde Pages y fuentes firmadas para
  la sesión, evitando que la recuperación dependa primero de servicios externos del navegador.
  Los demás extractores conservan su ruta anterior. Ver docs/tasks/FGX-020.md.
