<div align="center">

# 🎬 Frangaflix

### Plan de reestructuración

Ordenar el proyecto, testearlo automáticamente y dejarlo listo para crecer.<br>
**Gratis** y desplegado en **Cloudflare Pages**, como hoy.

![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-F38020?style=for-the-badge&logo=cloudflarepages&logoColor=white)
![D1](https://img.shields.io/badge/D1-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-E36002?style=for-the-badge&logo=hono&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)

[Arquitectura](#️-arquitectura) · [Flujos](#-flujos) · [Estructura](#-estructura) · [Stack](#-stack) · [Tests](#-tests) · [CI/CD](#-cicd) · [SDD](#-spec-driven-development) · [Migración](#️-migración)

</div>

> [!NOTE]
> **README temporal.** Vive en la rama `plan/reestructuracion` para revisar el plan
> antes de aplicarlo. El README original sigue en `main`.

---

## 🩺 Diagnóstico

**Se mantiene:** Cloudflare Pages + Pages Functions + D1. Es la mejor opción gratuita
para este caso: estáticos sin límite, base de datos junto a las funciones y nada que
mantener.

**Se corrige:**

| | Problema | Consecuencia | Acción |
|:-:|---|---|---|
| 🔓 | Adaptadores de Netlify sin uso | Doble mantenimiento; desplegado ahí, `/api/frame/*` queda **abierto sin login** | Eliminar Netlify |
| 🧩 | 5 funciones + 1 middleware | Ruteo y auth repartidos | Una función de entrada con router |
| 🗜️ | Código minificado a mano (líneas de ~3.000 caracteres) | Diffs imposibles de revisar | Escribir legible; el build minifica |
| 🌐 | 35 `<script>` unidos por globales `window.Fx*` | Dependencias implícitas por orden de carga | ES modules |
| 🧪 | 3 tests huérfanos y rotos; `npm test` con 29 `&&` | Falsa cobertura; falla con Node 18 | Vitest + `.nvmrc` |
| 🚦 | Sin CI | Nada valida antes de desplegar | GitHub Actions |
| 🤫 | 26 `catch{}` vacíos | Errores silenciosos | Registrar con contexto |

> [!WARNING]
> **Límite del plan gratuito:** 100.000 requests de Functions por día. Cada segmento
> HLS que pasa por `/api/frame/media` cuenta como uno y valida la sesión en D1.
> Una película de 2 h con segmentos de 6 s ≈ 1.200 requests → techo de
> **~80 películas por día**. Si una fuente se puede reproducir directo, no pasa por el proxy.

---

## 🏗️ Arquitectura

Un solo dominio. Los estáticos los sirve el CDN; todo lo que empieza con `/api`
entra por **una única función** que valida la sesión y deriva a cada ruta.

```mermaid
flowchart LR
    U(["👤 Navegador / TV / Cast"])

    subgraph CF["☁️ Cloudflare Pages · frangaflix.pages.dev"]
        direction TB
        S["📦 Estáticos<br/>HTML · JS · CSS"]
        F["⚡ functions/api/[[path]].js"]
        H{{"Hono<br/>auth middleware"}}
        R1["/api/frame"]
        R2["/api/cast"]
        R3["/api/account"]
        R4["/api/subtitles"]
        DB[("🗄️ D1<br/>cuentas · sesiones<br/>lista · progreso")]
        F --> H
        H --> R1 & R2 & R3 & R4
        H -. valida sesión .-> DB
        R3 --> DB
    end

    subgraph EXT["🌍 Servicios externos"]
        P["FrameXTV<br/>catálogo · fuentes"]
        SUB["OpenSubtitles<br/>Subtitle Cat"]
        META["Cinemeta · TVmaze"]
    end

    U -- "GET /" --> S
    U -- "/api/*" --> F
    U -. fichas .-> META
    R1 --> P
    R2 --> P
    R4 --> SUB
```

---

## 🔄 Flujos

### Reproducción

```mermaid
sequenceDiagram
    autonumber
    actor U as 👤 Usuario
    participant C as 🖥️ Cliente
    participant A as ⚡ /api/frame
    participant D as 🗄️ D1
    participant P as 🌍 Proveedor

    U->>C: Elige película o episodio
    C->>A: GET /stream?id&type&provider
    A->>D: ¿Sesión válida?
    D-->>A: ✅
    A->>P: Consulta fuentes
    P-->>A: Manifiesto HLS
    A-->>C: Fuentes con URLs reescritas
    loop Cada segmento (~6 s)
        C->>A: GET /media?path=…
        A->>P: Range request
        P-->>A: Segmento
        A-->>C: Stream
    end
    Note over C,A: Si la fuente falla, el cliente prueba<br/>el siguiente proveedor y conserva el minuto
```

### Inicio de sesión y sincronización

```mermaid
sequenceDiagram
    autonumber
    actor U as 👤 Usuario
    participant C as 🖥️ Cliente
    participant A as ⚡ /api/account
    participant D as 🗄️ D1

    U->>C: Usuario y contraseña
    C->>A: POST /session
    A->>D: Rate limit por usuario e IP
    A->>D: Busca la cuenta
    A->>A: PBKDF2 y comparación en tiempo constante
    A->>D: Guarda el hash del token
    A-->>C: Cookie __Host- HttpOnly
    C->>A: GET /library
    A-->>C: Lista · vistos · progreso
    C-)A: Cambios en segundo plano
```

---

## 📁 Estructura

Organizada **por funcionalidad**, con cliente y servidor separados.

```mermaid
flowchart TB
    subgraph CLIENT["🖥️ src/client"]
        direction TB
        MAIN["main.js"]
        subgraph FEAT["features/"]
            direction LR
            CAT["catalog"]
            PLY["player"]
            SUBS["subtitles"]
            CST["cast"]
            SER["series"]
            ACC["account"]
            TV["tv-mode"]
        end
        CORE["core/<br/>api · router · store · dom"]
        MAIN --> FEAT
        FEAT --> CORE
    end

    subgraph SERVER["⚡ src/server"]
        direction TB
        IDX["index.js · Hono"]
        ROUTES["routes/<br/>frame · cast · account · subtitles"]
        LIB["lib/<br/>auth · validación · respuestas"]
        IDX --> ROUTES --> LIB
    end

    CORE -- "fetch /api" --> IDX
```

> [!IMPORTANT]
> **Regla:** una feature solo se comunica con otra a través de `core/`.
> Agregar algo nuevo es crear una carpeta, no tocar seis archivos.

<details>
<summary><b>Ver árbol completo</b></summary>

```
frangaflix/
├─ src/
│  ├─ client/
│  │  ├─ main.js              ← único punto de entrada
│  │  ├─ index.html
│  │  ├─ core/                ← compartido por todas las features
│  │  │  ├─ api.js            fetch a /api y manejo de errores
│  │  │  ├─ router.js         /title, /watch
│  │  │  ├─ store.js          favoritos, historial, preferencias
│  │  │  └─ dom.js            $, esc, toast
│  │  ├─ features/
│  │  │  ├─ catalog/          home, búsqueda, filtros, sagas
│  │  │  ├─ player/           reproductor, controles, fuentes
│  │  │  ├─ subtitles/        OpenSubtitles, Subtitle Cat, ajustes
│  │  │  ├─ cast/
│  │  │  ├─ series/           temporadas, nuevos episodios
│  │  │  ├─ account/          sync, login, admin
│  │  │  └─ tv-mode/
│  │  └─ styles/              un CSS por feature
│  └─ server/
│     ├─ index.js             router Hono + auth middleware
│     ├─ routes/              frame, cast, account, subtitles
│     └─ lib/                 auth, validación, respuestas
├─ public/                    íconos, manifest, sw.js, vendor/hls.min.js
├─ functions/api/[[path]].js  ← delega en src/server/index.js
├─ migrations/                D1
├─ specs/                     specs de cada feature (ver SDD)
├─ tests/
│  ├─ client/
│  ├─ server/
│  └─ fixtures/               D1 en memoria, respuestas de proveedores
├─ .github/workflows/ci.yml
├─ .nvmrc
└─ vite.config.js
```

</details>

---

## 🧰 Stack

| Pieza | Elección | Motivo |
|---|---|---|
| ⚡ Build | **Vite** | Código legible con `import`; minifica y empaqueta al compilar |
| 📝 Lenguaje | **JS + `// @ts-check` + JSDoc** | Chequeo de tipos sin migrar a TypeScript, archivo por archivo |
| 🎨 UI | **Vanilla** | Reproductor, hls.js y Cast son APIs imperativas; un framework no resuelve el desorden actual |
| 🔀 Backend | **Hono** | Router mínimo para Workers; reemplaza 5 funciones y el middleware |
| 🧪 Tests | **Vitest** | `happy-dom` en cliente, `node` en servidor |
| ✨ Formato | **Prettier** | Formato automático y consistente |
| 🟢 Node | **`.nvmrc` → 22** | Mismo entorno local, en CI y en Cloudflare |
| 🚦 CI | **GitHub Actions** | Tests y build en cada push y PR |
| ☁️ Deploy | **Cloudflare Pages** | Sin cambios: `main` → producción, ramas → previews |

**Descartado:** Next.js (problemático en Cloudflare) · React (demasiado para este caso) · ORMs (D1 con SQL directo alcanza).

---

## 🧪 Tests

Dos proyectos de Vitest en un mismo config, cada uno con su entorno.

```mermaid
flowchart LR
    V["vitest run"] --> CL & SV
    CL["🖥️ client<br/>happy-dom"] --> T1["player · subtitles · series<br/>navegación · tv-mode · sync"]
    SV["⚡ server<br/>node + D1 en memoria"] --> T2["frame · cast · account<br/>auth · rate limit · migraciones"]
```

<details>
<summary><b>vite.config.js</b></summary>

```js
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

</details>

<details>
<summary><b>Scripts de package.json</b></summary>

```json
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

</details>

---

## 🚀 CI/CD

GitHub Actions **valida**; Cloudflare Pages **despliega**. Nada llega a producción
sin pasar la CI.

```mermaid
flowchart LR
    DEV(["💻 git push"]) --> GH["GitHub"]
    GH --> CI
    subgraph CI["🚦 GitHub Actions"]
        direction LR
        A1["format"] --> A2["test:server"] --> A3["test:client"] --> A4["build"]
    end
    GH --> CFP{"☁️ Cloudflare Pages"}
    CFP -- "rama" --> PRE["🔍 Preview"]
    CFP -- "main" --> PROD["🌐 Producción"]
    CI -. "✅ requerido para mergear" .-> PROD
```

<details>
<summary><b>.github/workflows/ci.yml</b></summary>

```yaml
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

</details>

---

## 📐 Spec-Driven Development

Cada feature nueva o cambio de comportamiento **empieza con una spec corta**, no con
código. La spec define qué se construye y cuándo está terminado; los tests salen de
sus criterios y el código se escribe para que esos tests pasen.

```mermaid
flowchart LR
    S1["📝 Spec<br/>specs/NNN-nombre.md"] --> S2["👀 Revisión"]
    S2 --> S3["🧪 Tests<br/>desde los criterios"]
    S3 --> S4["💻 Código"]
    S4 --> S5["🔀 PR<br/>referencia la spec"]
    S5 --> S6["🚦 CI"]
    S6 --> S7["✅ Merge<br/>spec → Implementada"]
    S2 -. "cambios" .-> S1
    S6 -. "falla" .-> S4
```

**Por qué sirve acá**

- 🎯 **Frena el crecimiento a puro parche:** si no hay spec, no hay feature.
- 🤖 **Mejor trabajo con IA:** se le pasa la spec al agente en vez de un pedido suelto, y el resultado se verifica contra los criterios.
- 📚 **Historial con contexto:** el *porqué* de cada decisión queda en `specs/`, no en mensajes sueltos dentro de `AGENTS.md`, que vuelve a tener solo reglas vigentes.
- 🧪 **Tests con sentido:** cada criterio de aceptación es, como mínimo, un test.

### Reglas

1. Una spec por feature o cambio de comportamiento. Los arreglos chicos no la necesitan.
2. Corta: si no entra en una pantalla, la feature es demasiado grande y se divide.
3. Los criterios de aceptación se escriben como *Dado / Cuando / Entonces*.
4. La spec se actualiza si el diseño cambia durante la implementación.
5. Estados: `Borrador` → `Aprobada` → `Implementada` (o `Descartada`).

<details>
<summary><b>Plantilla: <code>specs/000-plantilla.md</code></b></summary>

```markdown
# NNN · Nombre de la feature

**Estado:** Borrador · **Fecha:** AAAA-MM-DD

## Contexto
Qué problema hay hoy y por qué importa.

## Objetivo
Qué cambia para el usuario, en una o dos frases.

## Fuera de alcance
Lo que esta spec explícitamente no cubre.

## Criterios de aceptación
- **Dado** … **cuando** … **entonces** …
- **Dado** … **cuando** … **entonces** …

## Diseño
- Features afectadas: `features/…`
- Rutas de API: `/api/…`
- Cambios en D1: ninguno / migración `NNNN_…sql`

## Tests
- `tests/client/…` → criterios 1 y 2
- `tests/server/…` → criterio 3

## Riesgos
Qué puede romperse y cómo se detecta.
```

</details>

<details>
<summary><b>Ejemplo: <code>specs/001-fallback-de-proveedor.md</code></b></summary>

```markdown
# 001 · Fallback automático de proveedor

**Estado:** Aprobada · **Fecha:** 2026-10-17

## Contexto
Si una fuente falla a mitad de la reproducción, el usuario tiene que
elegir otro proveedor a mano y buscar el minuto donde estaba.

## Objetivo
Cambiar solo al siguiente proveedor y retomar en el mismo minuto.

## Fuera de alcance
Elegir el proveedor por calidad de imagen.

## Criterios de aceptación
- **Dado** un video en el minuto 42 **cuando** la fuente devuelve error
  **entonces** se carga el siguiente proveedor desde el minuto 42.
- **Dado** que fallan todos los proveedores **cuando** termina el último
  **entonces** se muestra un error claro y un botón para reintentar.
- **Dado** el modo Automático **cuando** se arma la lista **entonces**
  Bowler no participa.

## Diseño
- Features afectadas: `features/player/`
- Rutas de API: `/api/frame/stream`

## Tests
- `tests/client/player/fallback.test.js` → los tres criterios
```

</details>

---

## 🗺️ Migración

Seis etapas. Cada una se despliega sola y la app sigue funcionando entre una y otra.

```mermaid
flowchart LR
    E1["1️⃣ Limpieza<br/>Netlify · tests rotos<br/>.nvmrc · Prettier"]
    E2["2️⃣ Backend<br/>Hono · una función"]
    E3["3️⃣ CI + Vitest<br/>tests de servidor"]
    E4["4️⃣ Vite<br/>mismo código, con build"]
    E5["5️⃣ Features<br/>window.Fx → import"]
    E6["6️⃣ Tests de cliente<br/>a medida que se toca"]
    E1 --> E2 --> E3 --> E4 --> E5 --> E6
```

| Etapa | Riesgo | Esfuerzo |
|:-:|:-:|:-:|
| 1️⃣ Limpieza | 🟢 Bajo | Una tarde |
| 2️⃣ Backend | 🟢 Bajo | 1–2 días |
| 3️⃣ CI + Vitest | 🟢 Bajo | 1 día |
| 4️⃣ Vite | 🟡 Medio | 1 día |
| 5️⃣ Features | 🟡 Medio | Incremental |
| 6️⃣ Tests de cliente | 🟢 Bajo | Incremental |

---

## 🛠️ Desarrollo (mientras tanto)

Hasta aplicar el plan, el proyecto funciona igual que en `main`:

```bash
nvm use 22
npm test
npm run build
npx wrangler@4.151.0 pages dev dist
```

Cuentas y D1: ver [docs/cloudflare-accounts.md](docs/cloudflare-accounts.md).
