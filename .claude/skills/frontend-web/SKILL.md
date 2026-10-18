---
name: frontend-web
description: Escribir o cambiar el frontend de Frangaflix (JavaScript sin framework, hls.js, Cast, modo TV; hoy en web/, después de FGX-005 en src/client/ con Vite). Usar para cualquier cambio de UI o del reproductor; ver code-review.md al revisar y testing.md para verificar.
---

# Frontend (JavaScript sin framework)

Arquitectura: `.claude/context/architecture.md`. Reglas: `.claude/rules/languages/javascript.md` y
`frontend.md`. No repetirlas; seguirlas.

## Forma actual (`web/`)

- Scripts clásicos cargados en orden desde `index.html`. Comparten variables de nivel superior y
  objetos `window.Fx*`.
- Un script nuevo se agrega a `index.html` en el lugar correcto del orden y, si tiene lógica, a los
  tests (`npm test`).
- `app.js` tiene estado y ruteo; `direct.js` el reproductor; `sources.js` y
  `provider-extractors.js` las fuentes; `subtitles.js`, `subtitlecat.js` y `subtitle-match.js` los
  subtítulos; `cast.js` Chromecast; `tv-mode.js` el control remoto; `account-sync.js` la
  sincronización.
- `sw.js` no cachea nada: solo muestra una página sin conexión. No guardar en caché páginas con
  sesión, archivos personales ni videos.

## Forma objetivo (`src/client/`, después de `FGX-005`)

- `main.js` es el único punto de entrada.
- `core/`: `api.js` (fetch a `/api`, errores, timeouts), `router.js`, `store.js`, `dom.js`.
- `features/<feature>/`: un `index.js` que exporta la API pública de la feature y los módulos
  internos al lado. Una feature solo importa de `core/`, nunca de otra feature.
- `styles/<feature>.css` importado desde la feature.

## Red

- Toda llamada a `/api` pasa por el cliente de `core/api.js` (o el helper equivalente actual): un
  solo lugar para timeouts, cancelación y formato de errores.
- Cancelar los requests viejos cuando el usuario cambia de título, fuente o búsqueda (carreras).

## Reproductor

- No descartar fuentes antes de probarlas (`AGENTS.md`). El idioma solo ordena, excepto Bowler: solo inglés/español identificados, por pedido del
  usuario. No quitar ese filtro. Ver `docs/specs/fuentes.md`.
- Cambiar de fuente conserva el minuto; fallar una fuente pasa a la siguiente en Automático.
- Bowler nunca participa en Automático (solo selección manual).

## Flujo de trabajo

1. Encontrar la feature más parecida y copiar su forma.
2. Implementar con estados de carga, vacío y error.
3. Test de la lógica nueva (`testing.md`).
4. Correr la suite y recorrer el flujo en el navegador, en celular y, si aplica, en modo TV.
