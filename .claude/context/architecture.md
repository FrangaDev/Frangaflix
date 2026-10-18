# Arquitectura actual

Describe el código **como está hoy**. La estructura objetivo está en
`.claude/plans/reestructuracion.md`; actualizar este archivo a medida que se cierran las tareas
`FGX-00n`.

## Carpetas

| Ruta                            | Contenido                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `web/`                          | Fuente del frontend: `index.html`, scripts clásicos, `style.css`, `sw.js`, manifest, íconos, `catalog.json`, `vendor/hls.min.js` |
| `server/`                       | Lógica de las APIs, independiente de la plataforma (recibe `Request`, devuelve `Response`)                                       |
| `functions/api/`                | Entrada única `[[path]].js` de Pages mediante handle(app) de Hono                                                                |
| `migrations/`                   | Migraciones de D1 (`0001_user_library.sql`, `0002_accounts.sql`)                                                                 |
| `scripts/`                      | `build.mjs` (Vite), `classic-assets.mjs`, `build-contract.mjs`, `validate.mjs`, `manage-users.mjs`                               |
| `tests/`                        | Vitest: client (happy-dom), server (Node) y fixtures (D1 en memoria con node:sqlite)                                             |
| `docs/`                         | Documentación funcional, releases, tareas (`tasks/`) y specs (`specs/`)                                                          |
| `.github/workflows/ci.yml`      | Verifica PRs y main con formato, lint, server, client, build y validate                                                          |
| `.github/workflows/release.yml` | Verifica y publica la release al subir un tag `v*`                                                                               |

`dist/` se genera con `npm run build` y no se versiona.

## Frontend

- Sin framework; Vite compila HTML/CSS. `index.html` mantiene los `<script defer>` en orden fijo.
- Los scripts son clásicos, no módulos. Comparten estado de dos formas:
  - variables y funciones de nivel superior de un script que otros usan directamente
    (por ejemplo `normalize`, `$` y `esc` de `app.js`);
  - objetos globales `window.Fx*` (`FxAccount`, `FxMetadata`, etc.).
- El orden de carga es una dependencia implícita: mover un `<script>` puede romper otro.
- `app.js` tiene el estado principal (vista, favoritos, historial, ruta) y el ruteo de `/title/*`
  y `/watch/*`. `direct.js` es el reproductor propio.
- Persistencia local en `localStorage`; con sesión iniciada, `account-sync.js` sincroniza lista,
  vistos y progreso con D1.
- Código formateado con Prettier; ESLint aplica controles mínimos de errores por entorno (FGX-002).

## Backend

`server/app.js` monta Hono y delega cada familia de API en su módulo de server/. La entrada de
Pages es functions/api/[[path]].js con handle(app), sin adaptadores ni middleware adicionales.

| Ruta                                                       | Módulo                          | Qué hace                                                              |
| ---------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------- |
| `/api/frame/{home,search,providers,details,season,stream}` | `frame.js`                      | Consulta a FrameXTV con parámetros en lista blanca                    |
| `/api/frame/media`                                         | `frame.js`                      | Proxy de video y listas HLS (reescribe URLs), con `Range`             |
| `/api/cast/{prepare,subtitle,...}`                         | `cast.js`                       | Pases firmados (HMAC) para Chromecast y proxy de medios y subtítulos  |
| `/api/account/{session,login,logout,password,library}`     | `account.js`, `account-auth.js` | Sesiones, contraseñas y biblioteca sincronizada                       |
| `/api/account/admin/users`                                 | `account-admin.js`              | Alta, baja y cambio de contraseña de usuarios (solo `ADMIN_USERNAME`) |
| `/api/opensubtitles/*`                                     | `opensubtitles.js`              | Búsqueda y descarga de subtítulos                                     |
| `/api/subtitlecat/*`                                       | `subtitlecat.js`                | Búsqueda y descarga de subtítulos                                     |

- `protectProviders` en `server/app.js` exige sesión en `/api/frame/*`, `/api/subtitlecat/*` y
  `/api/opensubtitles/*` cuando `ACCOUNTS_ENABLED` es `true`. El mismo middleware se ejecuta en las pruebas del router y en Cloudflare.
- `provider-recovery.js` resuelve fuentes alternativas cuando falla un proveedor.
- Las respuestas de error no tienen un formato único: `frame.js` usa `{success:false,error}` y el
  resto `{error}`.

## Autenticación

- Contraseñas con PBKDF2-SHA256, 100.000 iteraciones y salt por cuenta.
- Token de sesión aleatorio de 32 bytes; en D1 se guarda solo su SHA-256.
- Cookie `__Host-frangaflix-session`: `HttpOnly`, `Secure`, `SameSite=Lax`, 30 días.
- Límite de intentos atómico en D1: 10 por usuario y 30 por IP cada 15 minutos.
- Cambiar la contraseña cierra todas las sesiones de la cuenta.

## D1

| Tabla              | Contenido                                                               |
| ------------------ | ----------------------------------------------------------------------- |
| `accounts`         | Usuario, hash, salt, iteraciones, activo                                |
| `account_sessions` | Hash del token, usuario, vencimiento                                    |
| `login_attempts`   | Contadores de intentos por bucket                                       |
| `library_records`  | Favoritos, historial y vistos por usuario, con versión y borrado lógico |

## Cómo correr y verificar

Requiere Node 22.16 o posterior (`nvm use`; no se presupone la versión del host).

```bash
npm run check                         # formato → lint → suites activas → build → validate
npm run build                         # Vite y copia explícita de scripts clásicos a dist/
npm run validate                      # chequeos de scripts, manifest e íconos
npx wrangler@4.151.0 pages dev dist   # funciones y estáticos en local
```

`npm test` usa Vitest con dos proyectos: client (happy-dom) y server (Node), con scripts
independientes test:client/test:server y test:watch. Los tests clásicos conservan sus aserciones
node:assert dentro de describe/it. Las integraciones con D1 y APIs permanecen en server aunque
carguen el cliente en una VM. Las fixtures están en tests/fixtures/.

`build:pages` ejecuta `check`, de modo que Pages falla si los tests o la validación fallan.
La protección de main es configuración externa; ver `docs/specs/despliegue-y-validacion.md`.
El plan canónico es `docs/reestructuracion.md`.

## Build durante la transición a módulos

vite.config.js usa web como raíz, publicDir desactivado y salida limpia en dist. El plugin
scripts/classic-assets.mjs marca temporalmente los scripts clásicos con vite-ignore; Vite retira
la marca sin empaquetarlos. writeBundle copia todo web excepto index.html, que genera Vite.
Los archivos clásicos, vendor, catálogo, SW, manifest, íconos y headers conservan sus bytes y URLs.
HTML referencia CSS, manifest e íconos procesados por Vite en assets; las URLs originales siguen
presentes para compatibilidad. No se toca la lógica del frontend ni el router Hono.
validateFrontend comprueba orden, modo y contenido de los scripts, igualdad de cada recurso
estático y referencias HTML/CSS/manifest. La conversión a módulos sigue pendiente en FGX-005.
