---
name: backend-cloudflare
description: Escribir o cambiar el backend de Frangaflix en Cloudflare Pages Functions y D1 (hoy router Hono en server/app.js y entrada única functions/api/[[path]].js, trasladado a src/server en FGX-005) — rutas de /api, proxies de proveedores, auth, sesiones y biblioteca. Usar para cualquier cambio del lado del servidor; ver code-review.md al revisar y database.md para D1 y migraciones.
---

# Backend (Cloudflare Pages Functions + D1)

Arquitectura: `.claude/context/architecture.md`. Reglas: `.claude/rules/rules.md`,
`rules/languages/api.md` y `security.md`.

## Forma actual

- La lógica vive en `server/<api>.js`: una función que recibe `(request, env)` y devuelve un
  `Response`. No depende de la plataforma.
- `server/app.js` delega en los handlers y exige sesión para proveedores y búsquedas de subtítulos.
- `functions/api/[[path]].js` expone handle(app) de hono/cloudflare-pages. Cast conserva pases sin cookie.
- Auth en `server/account-auth.js` (`authenticate`, `login`, `verifyCredentials`). No reescribirla:
  usarla.

## Forma objetivo (router en FGX-004; traslado de archivos en FGX-005)

- `src/server/index.js` crea la app Hono, monta el middleware de auth y las rutas.
- `functions/api/[[path]].js` exporta `onRequest = handle(app)` (`hono/cloudflare-pages`).
- `src/server/routes/<api>.js`: un router por API. Validación y lógica en funciones aparte
  (`src/server/lib/`), el handler solo orquesta.
- `env` (bindings `DB`, `ACCOUNTS_ENABLED`, `ADMIN_USERNAME`) se lee de `c.env`, nunca de globales.

## Proxies de proveedores

- Lista blanca de rutas y parámetros con regex anclados y longitud máxima.
- `fetch` con timeout (`AbortSignal.timeout`) combinado con `request.signal`, y `redirect: 'manual'`.
- Tamaño máximo de la respuesta antes de parsear; reescribir URLs solo si están en lista blanca.
- `provider-recovery.js` es el camino alternativo cuando falla un proveedor: reusarlo.

## Plan gratuito

- Cada request a una función cuenta. No agregar requests por segmento de video ni lecturas de D1
  por request sin justificarlo en la tarea.

## Flujo de trabajo

1. Encontrar la ruta más parecida y copiar su forma.
2. El cambio más chico que funcione.
3. Tests positivo y negativo; D1 con la fixture (`testing.md` de las reglas).
4. Correr la suite y reportar resultados.
