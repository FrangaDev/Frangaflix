---
name: frontend-web
description: Escribir o cambiar el frontend de Frangaflix (JavaScript sin framework, hls.js, Cast, modo TV; en src/client/ con Vite). Usar para cualquier cambio de UI o del reproductor; ver code-review.md al revisar y testing.md para verificar.
---

# Frontend (JavaScript sin framework)

Arquitectura: `.claude/context/architecture.md`. Reglas: `.claude/rules/languages/javascript.md` y
`frontend.md`. No repetirlas; seguirlas.

## Forma actual (`src/client/`)

- `main.js` es la única entrada modular y compone las dependencias explícitas de cada factory.
- `core/` concentra API compartida, rutas, biblioteca y DOM; no la lógica de player o subtítulos.
- `features/<feature>/index.js` exporta la API pública; los módulos internos viven al lado.
  Una feature importa sus propios módulos y core, nunca otra feature. ESLint controla ese límite.
- No usar objetos window.Fx ni variables compartidas implícitas. Los contratos tardíos se conectan
  en main, manteniendo el estado privado de cada instancia.
- `styles/index.css` importa las secciones por funcionalidad en su orden de cascada.
- Recursos sin transformar en public. El SW no cachea páginas con sesión, archivos ni videos.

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
