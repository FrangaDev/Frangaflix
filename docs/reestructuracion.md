<div align="center">

# Plan de reestructuración de Frangaflix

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
> **Estado al 18/10/2026:** implementación completada hasta FGX-005; arquitectura vigente en
> `.claude/context/architecture.md`. Las comprobaciones remotas se registran por separado.
>
> **Plan canónico.** Integra las dos propuestas revisadas. Las tareas pendientes no describen
> funcionalidades ya implementadas. Los contratos actuales se conservan durante cada etapa.

---

## 🩺 Diagnóstico

**Se mantiene:** Cloudflare Pages + Pages Functions + D1. Es la mejor opción gratuita
para este caso: estáticos sin límite, base de datos junto a las funciones y nada que
mantener.

**Se corrige:**

|     | Problema                                               | Consecuencia                                                                    | Acción                              |
| :-: | ------------------------------------------------------ | ------------------------------------------------------------------------------- | ----------------------------------- |
| 🔓  | Adaptadores de Netlify sin uso                         | Doble mantenimiento; desplegado ahí, `/api/frame/*` queda **abierto sin login** | Eliminar Netlify                    |
| 🧩  | 5 funciones + 1 middleware                             | Ruteo y auth repartidos                                                         | Una función de entrada con router   |
| 🗜️  | Código minificado a mano (líneas de ~3.000 caracteres) | Diffs imposibles de revisar                                                     | Escribir legible; el build minifica |
| 🌐  | Scripts clásicos unidos por globales `window.Fx*`      | Dependencias implícitas por orden de carga                                      | ES modules                          |
| 🧪  | 3 tests históricos obsoletos fuera de la suite activa  | Resolver su cobertura vigente                                                   | Vitest + `.nvmrc`                   |
| 🚦  | CI de base en FGX-006                                  | Falta extenderla con Vitest/formato/lint                                        | FGX-002 y FGX-003                   |
| 🤫  | 26 `catch{}` vacíos                                    | Errores silenciosos                                                             | Registrar con contexto              |

> [!WARNING]
> **Límite del plan gratuito:** 100.000 requests de Functions por día. Cada segmento
> HLS que pasa por `/api/frame/media` cuenta como uno y valida la sesión en D1.
> Una película de 2 h con segmentos de 6 s ≈ 1.200 requests → techo de
> **~80 películas por día**. Si una fuente se puede reproducir directo, no pasa por el proxy.

---

## 🏗️ Arquitectura

Un solo dominio. Los estáticos los sirve el CDN; todo lo que empieza con `/api`
entrará por **una única función** que aplica la autorización correspondiente a cada ruta.
El contrato obligatorio está en [API y autenticación](specs/api-y-autenticacion.md): login
no requiere sesión previa; Cast media/subtitle usan pases firmados y no cookies de la TV.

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
    C->>A: POST /login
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
> La composición entre features se define en `main.js` mediante contratos explícitos.
> `core/` no debe convertirse en un almacén de toda la lógica de reproducción.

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
├─ docs/tasks/                tareas FGX y su validación
├─ docs/specs/                comportamiento vigente por dominio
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

| Pieza       | Elección                        | Motivo                                                                                       |
| ----------- | ------------------------------- | -------------------------------------------------------------------------------------------- |
| ⚡ Build    | **Vite**                        | Código legible con `import`; minifica y empaqueta al compilar                                |
| 📝 Lenguaje | **JS + `// @ts-check` + JSDoc** | Chequeo de tipos sin migrar a TypeScript, archivo por archivo                                |
| 🎨 UI       | **Vanilla**                     | Reproductor, hls.js y Cast son APIs imperativas; un framework no resuelve el desorden actual |
| 🔀 Backend  | **Hono**                        | Router mínimo para Workers; reemplaza 5 funciones y el middleware                            |
| 🧪 Tests    | **Vitest**                      | `happy-dom` en cliente, `node` en servidor                                                   |
| ✨ Formato  | **Prettier**                    | Formato automático y consistente                                                             |
| 🟢 Node     | **`.nvmrc` → 22**               | Mismo entorno local, en CI y en Cloudflare                                                   |
| 🚦 CI       | **GitHub Actions**              | Tests y build en cada push y PR                                                              |
| ☁️ Deploy   | **Cloudflare Pages**            | Sin cambios: `main` → producción, ramas → previews                                           |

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
  "build:pages": "npm run check",
  "check": "npm test && npm run build && npm run validate",
  "validate": "node scripts/validate.mjs",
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

GitHub Actions **valida** y Cloudflare Pages **despliega** de manera independiente.
El bloqueo efectivo de build está en `build:pages`: ejecuta `npm run check` y solo termina
correctamente si pasan tests, build y validación. No se presupone que Pages espere a Actions.
Además se recomienda configurar un ruleset de `main` con PR y el check `verificar` obligatorio;
es una configuración de GitHub, no un efecto de subir el YAML. Su estado se registra por separado.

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
    CI -. "check para el PR; requiere ruleset" .-> GH
    CFP -- "tests + build + validate" --> PROD
```

<details>
<summary><b>.github/workflows/ci.yml</b></summary>

```yaml
name: Verificar cambios
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
jobs:
  verificar:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm run check
```

</details>

---

## 📐 Spec-Driven Development

- `docs/tasks/FGX-nnn.md` registra el pedido, criterios, implementación y validación. Estados:
  Pendiente, En curso, Hecha.
- `docs/specs/` describe exclusivamente el comportamiento vigente por dominio. No tiene estados
  de tarea ni un archivo por cambio histórico.
- El índice está en [docs/specs](specs/README.md); las reglas del flujo en
  [Spec-Driven Development](../.claude/practices/spec-driven-development.md).
- Una tarea y su prueba de regresión se preparan antes de cambiar el comportamiento; la spec se
  actualiza al entregar. Un criterio de aceptación debe ser verificable.

---

## 🗺️ Migración

Cada tarea se valida y publica por separado. No se cambian rutas públicas, cookies, formatos
D1, claves de localStorage, progreso ni ajustes durante un traslado de archivos.

| Orden | Tarea   | Alcance                                                               | Depende de |
| ----- | ------- | --------------------------------------------------------------------- | ---------- |
| 0     | FGX-006 | Unificar planes, contrato API, CI de base y build protegido           | —          |
| 1     | FGX-001 | Retirar Netlify sin perder cobertura; resolver tests históricos; Node | 006        |
| 2     | FGX-002 | Formato y lint en commits separados                                   | 001        |
| 3     | FGX-003 | Vitest cliente/servidor y extensión de la CI existente                | 002        |
| 4     | FGX-004 | Hono: conservar rutas, autorización y streaming                       | 003        |
| 5     | FGX-007 | Vite: copia explícita de scripts clásicos y recursos                  | 004        |
| 6     | FGX-005 | Módulos/features incrementales, contratos y persistencia              | 007        |

### Transición de scripts clásicos a Vite

El ejemplo de `vite.config.js` de arriba es el objetivo **después** de convertir a módulos.
Durante FGX-007 se mantiene la raíz `web/` y se copian explícitamente los scripts clásicos y
los recursos necesarios a `dist/`, preservando su orden. Vite no copia automáticamente los
`<script>` sin `type="module"`. Un build exitoso no demuestra que esos archivos existan.
La validación debe verificar cada referencia del HTML y abrir la salida compilada en navegador.

### Criterios de avance y vuelta atrás

- Antes de cada etapa: registrar el commit anterior, los comandos que pasan y las rutas/formato
  de datos que no pueden cambiar. No borrar casos de prueba vigentes al migrar el runner.
- Antes de cambiar el router: probar la cadena completa middleware → adaptador → handler, incluida
  una TV sin cookie con pase válido, preflight, HEAD, Range, CORS y pases revocados.
- Desde FGX-036, las previews que incorporen el cambio comparten D1 con producción por pedido
  del usuario. Las pruebas automatizadas y los datos sintéticos usan bases locales de prueba.
  No hacer pruebas de escritura sin comprobarlo.
- Para cambios solo de código, volver al commit anterior mediante revert y redeploy. Si aparece
  una migración de datos, se exige un plan propio, compatible con la versión anterior.
- No se prueba Cast físico con un DOM simulado. Las pruebas automáticas cubren la lógica; la TV
  requiere una pasada manual y sus límites quedan documentados.
- La configuración de Cloudflare permanece `npm run build:pages`, salida `dist` y binding `DB`.
- `// @ts-check` ayuda al editor; no se considera chequeo de CI hasta incorporar un comando y su
  configuración. Las versiones de dependencias nuevas se fijan y se guarda el lockfile.

---

## 🛠️ Desarrollo (mientras tanto)

Hasta aplicar el plan, el proyecto funciona igual que en `main`:

```bash
nvm use 22
npm test
npm run build
npx wrangler@4.151.0 pages dev dist
```

Cuentas y D1: ver [cloudflare-accounts.md](cloudflare-accounts.md).
