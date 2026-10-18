# Plan: reestructuración

Versión completa con diagramas: `README.md` de la rama `plan/reestructuracion`.

## Objetivo

Un proyecto ordenado, legible y testeado automáticamente, que siga gratis y desplegado en
Cloudflare Pages.

## Stack objetivo

| Pieza | Elección |
|---|---|
| Build | Vite |
| Lenguaje | JavaScript con `// @ts-check` y JSDoc |
| UI | Sin framework |
| Backend | Hono sobre Pages Functions (`hono/cloudflare-pages`) |
| Tests | Vitest con dos proyectos: `client` (`happy-dom`) y `server` (`node` + D1 en memoria) |
| Formato y lint | Prettier + ESLint mínimo |
| Node | `.nvmrc` con 22 |
| CI | GitHub Actions |
| Deploy | Cloudflare Pages, sin cambios |

Descartado: Next.js, React, ORMs y TypeScript completo.

## Estructura objetivo

```
src/
  client/
    main.js           único punto de entrada
    index.html
    core/             api, router, store, dom
    features/         catalog, player, subtitles, cast, series, account, tv-mode
    styles/
  server/
    index.js          app Hono + middleware de auth
    routes/           frame, cast, account, subtitles
    lib/              auth, validación, respuestas
public/               íconos, manifest, sw.js, vendor/
functions/api/[[path]].js
migrations/
tests/{client,server,fixtures}/
```

Regla: una feature solo se comunica con otra a través de `core/`.

## Tareas, en orden

| Tarea | Qué | Depende de |
|---|---|---|
| `FGX-001` | Limpieza: Netlify, tests rotos, `.nvmrc` | |
| `FGX-002` | Formateo y lint: Prettier, ESLint mínimo, `.git-blame-ignore-revs` | 001 |
| `FGX-003` | CI con GitHub Actions y Vitest con proyectos `client` y `server` | 002 |
| `FGX-004` | Cambio de estructura de herramientas: build con Vite y backend con Hono | 003 |
| `FGX-005` | Separación de front y back en `src/client` y `src/server`, features y `core/` | 004 |

Cada tarea es un PR propio y se despliega sola. La app funciona igual entre una y otra.

## Riesgos conocidos

- Los scripts del frontend comparten variables de nivel superior (por ejemplo `normalize` de
  `app.js`). Al convertirlos en módulos esas referencias dejan de existir: hay que exportarlas e
  importarlas explícitamente. Por eso `FGX-004` mantiene los scripts clásicos y `FGX-005` los
  convierte.
- `release.yml` usa `npm run build:pages` y `npm run validate`: cualquier cambio de scripts tiene
  que mantenerlo funcionando.
- `AGENTS.md` pide mantener el adaptador de Netlify: hay que actualizarlo en `FGX-001`.
