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

| Servicio                   | Para qué                                           | Cómo se accede                                                       |
| -------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| FrameXTV                   | Catálogo, búsqueda, proveedores y fuentes de video | `/api/frame/*` (proxy propio, la red del usuario bloquea el dominio) |
| OpenSubtitles (Stremio v3) | Búsqueda de subtítulos                             | `/api/opensubtitles/*`                                               |
| Subtitle Cat               | Subtítulos descargables                            | `/api/subtitlecat/*`                                                 |
| Cinemeta / Stremio         | Identificación y fichas                            | Directo desde el navegador                                           |
| TVmaze                     | Temporadas, episodios y miniaturas                 | Directo desde el navegador                                           |
| hls.js                     | Reproducción HLS                                   | Vendorizado en `web/vendor/`                                         |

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
- En marcha: la reestructuración del proyecto (`.claude/plans/reestructuracion.md`), con plan canónico en `docs/reestructuracion.md`. FGX-006 establece la base de validación;
  FGX-001 y FGX-002 están completadas; FGX-003 a FGX-005 y FGX-007 siguen pendientes.
