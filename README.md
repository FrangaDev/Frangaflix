# 🎬 Frangaflix · Plan de reestructuración

> **README temporal.** Este archivo describe la estructura y el stack propuestos
> para ordenar el proyecto. Vive en la rama `plan/reestructuracion` para revisarlo
> antes de aplicar cambios. El README original sigue en `main`.

**Objetivo:** un proyecto ordenado, fácil de extender y testeado automáticamente,
que **siga siendo gratis** y **siga desplegándose en Cloudflare Pages**
(`frangaflix.pages.dev`), sin agregar complejidad innecesaria.

---

## 1. Diagnóstico del deploy actual

**Se mantiene:** Cloudflare Pages + Pages Functions + D1. Es la mejor opción
gratuita para este caso: estáticos sin límite, base de datos junto a las
funciones y nada que mantener.

**Se corrige:**

| Problema | Consecuencia | Acción |
|---|---|---|
| Adaptadores de Netlify que no se usan (`netlify/`, `netlify.toml`, `validate-netlify.mjs`, tests de Netlify) | Doble mantenimiento; si se despliega en Netlify, `/api/frame/*` queda **abierto sin login** porque el middleware de auth solo existe en Cloudflare | Eliminar Netlify |
| 5 funciones + 1 middleware en `functions/api/` | Ruteo y auth repartidos | Una sola función de entrada con router |
| Código minificado a mano (líneas de hasta ~3.000 caracteres) | Diffs imposibles de revisar, `git blame` inútil | Escribir legible y que el build minifique |
| 35 `<script defer>` comunicados por globales `window.Fx*` | Dependencias implícitas por orden de carga | ES modules con `import`/`export` |
| 3 tests huérfanos y rotos (`audio`, `providers`, `provider-fallback`) | Falsa sensación de cobertura | Arreglarlos o borrarlos |
| `npm test` es una cadena de 29 `&&` y falla con Node 18 | Fácil olvidar tests; entorno no reproducible | Vitest + `.nvmrc` |
| Sin CI | Nada valida los cambios antes de desplegar | GitHub Actions |
| 26 `catch{}` vacíos | Errores silenciosos | Registrar con contexto |

### Límites del plan gratuito a tener en cuenta

- **Pages Functions / Workers:** 100.000 requests por día.
- **D1:** 5 millones de filas leídas y 100.000 escritas por día.

Cada segmento HLS que pasa por `/api/frame/media` es **un request** y además
valida la sesión en D1. Una película de 2 h con segmentos de 6 s ≈ 1.200
requests → techo aproximado de **80 películas por día**. Regla: si una fuente se
puede reproducir directo, no pasa por el proxy.

---

## 2. Estructura propuesta

Organizada **por funcionalidad**, con cliente y servidor separados:

```
frangaflix/
├─ src/
│  ├─ client/
│  │  ├─ main.js              ← único punto de entrada
│  │  ├─ index.html
│  │  ├─ core/                ← compartido por todas las funcionalidades
│  │  │  ├─ api.js            (fetch a /api y manejo de errores)
│  │  │  ├─ router.js         (/title, /watch)
│  │  │  ├─ store.js          (favoritos, historial, preferencias)
│  │  │  └─ dom.js            ($, esc, toast)
│  │  ├─ features/
│  │  │  ├─ catalog/          (home, búsqueda, filtros, sagas)
│  │  │  ├─ player/           (reproductor, controles, fuentes, aspect ratio)
│  │  │  ├─ subtitles/        (OpenSubtitles, Subtitle Cat, match, ajustes)
│  │  │  ├─ cast/
│  │  │  ├─ series/           (temporadas, nuevos episodios)
│  │  │  ├─ account/          (sync, login, admin)
│  │  │  └─ tv-mode/
│  │  └─ styles/              (un CSS por funcionalidad)
│  └─ server/
│     ├─ index.js             ← router único (Hono) con auth como middleware
│     ├─ routes/              (frame, cast, account, subtitles)
│     └─ lib/                 (auth, validación, respuestas)
├─ public/                    (íconos, manifest, sw.js, vendor/hls.min.js)
├─ functions/api/[[path]].js  ← 3 líneas: delega en src/server/index.js
├─ migrations/                (D1)
├─ tests/
│  ├─ client/                 (lógica de UI con DOM simulado)
│  ├─ server/                 (rutas, auth, D1)
│  └─ fixtures/               (D1 en memoria, respuestas de proveedores)
├─ .github/workflows/ci.yml
├─ .nvmrc
└─ vite.config.js
```

**Regla principal:** cada funcionalidad es una carpeta y solo se comunica con
otras a través de `core/`. Agregar algo nuevo = crear una carpeta, no tocar
seis archivos.

---

## 3. Stack

| Pieza | Elección | Motivo |
|---|---|---|
| Build | **Vite** | Código legible con `import`; minifica y empaqueta al compilar. Cloudflare Pages lo construye gratis. |
| Lenguaje | **JavaScript + `// @ts-check` + JSDoc** | Chequeo de tipos sin migrar a TypeScript; se activa archivo por archivo. |
| UI | **Vanilla, sin framework** | El reproductor, hls.js y Cast son APIs imperativas; un framework cuesta semanas y no resuelve el desorden actual. |
| Backend | **Hono** | Router mínimo pensado para Workers; reemplaza las 5 funciones, el middleware y el ruteo manual. |
| Tests | **Vitest** (`happy-dom` en cliente, `node` en servidor) | Reemplaza el DOM falso hecho a mano y la cadena de `&&`. |
| Formato | **Prettier** | Formato automático y consistente. |
| Node | **`.nvmrc` con 22** | Mismo entorno local, en CI y en Cloudflare. |
| CI | **GitHub Actions** | Tests y build en cada push y PR; gratis dentro del cupo mensual de repos privados. |
| Deploy | **Cloudflare Pages (sin cambios)** | Integración con Git: `main` → producción, otras ramas → previews. |

**Descartado:** Next.js (problemático en Cloudflare), React (demasiado para
este caso), ORMs (D1 con SQL directo alcanza).

---

## 4. Tests: separación cliente / servidor

Vitest con dos proyectos en un mismo config, cada uno con su entorno:

```js
// vite.config.js
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/client',
  publicDir: '../../public',
  build: { outDir: '../../dist', emptyOutDir: true },
  test: {
    root: '.',
    projects: [
      {
        test: {
          name: 'client',
          include: ['tests/client/**/*.test.js'],
          environment: 'happy-dom',
        },
      },
      {
        test: {
          name: 'server',
          include: ['tests/server/**/*.test.js'],
          environment: 'node',
        },
      },
    ],
  },
});
```

```json
// package.json (scripts)
{
  "dev": "vite",
  "build": "vite build",
  "preview": "npx wrangler pages dev dist",
  "test": "vitest run",
  "test:client": "vitest run --project client",
  "test:server": "vitest run --project server",
  "format": "prettier --write .",
  "format:check": "prettier --check ."
}
```

| Proyecto | Qué cubre | Entorno |
|---|---|---|
| `client` | Reproductor, fuentes, subtítulos, series, navegación, modo TV, sync de cuenta | `happy-dom` |
| `server` | `/api/frame`, `/api/cast`, `/api/account`, subtítulos, auth, rate limiting, migraciones | `node` + D1 en memoria (`tests/fixtures/d1.js`, basado en `node:sqlite`) |

Los tests actuales se mueven a la carpeta correspondiente a medida que se toca
cada funcionalidad.

---

## 5. CI con GitHub Actions

```yaml
# .github/workflows/ci.yml
name: CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run format:check
      - run: npm run test:server
      - run: npm run test:client
      - run: npm run build
```

- Cliente y servidor se ejecutan como pasos separados: si falla uno, se ve cuál.
- El deploy lo sigue haciendo Cloudflare Pages desde Git; la CI solo valida.
- Opcional: en GitHub, proteger `main` para exigir que la CI pase antes de mergear.

---

## 6. Migración por etapas

Cada etapa se despliega sola y la app sigue funcionando entre una y otra.

1. **Limpieza** — eliminar Netlify y los 3 tests rotos; agregar `.nvmrc` y Prettier.
2. **Backend** — pasar a Hono con una sola función de entrada y auth como middleware.
3. **CI + Vitest** — crear el workflow y los proyectos `client` / `server`; migrar primero los tests de servidor.
4. **Vite** — `main.js` importa los scripts actuales en el mismo orden. Mismo código, ahora con build.
5. **Features** — mover cada archivo a `features/`, reemplazando sus `window.Fx*` por `import`.
6. **Tests de cliente** — pasarlos a Vitest a medida que se toca cada funcionalidad.

---

## Desarrollo (mientras tanto)

Hasta aplicar el plan, el proyecto sigue funcionando igual que en `main`:

```bash
nvm use 22
npm test
npm run build
npx wrangler@4.151.0 pages dev dist
```

Cuentas y D1: ver [docs/cloudflare-accounts.md](docs/cloudflare-accounts.md).
