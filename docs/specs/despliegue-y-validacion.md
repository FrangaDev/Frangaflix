# Despliegue y validación

## Comandos vigentes

- `.nvmrc`: línea Node 22; mínimo declarado en package.json: 22.16.
- `npm ci`: instala según el lockfile versionado.
- `npm test`: descubre y ejecuta todos los archivos `tests/*.test.mjs` con el runner nativo
  de Node. Los casos vigentes de los tres tests históricos se migraron en FGX-001.
- `npm run build`: `scripts/build.mjs` copia `web/` a `dist/`.
- `npm run validate`: `scripts/validate.mjs` comprueba scripts, recursos, manifest, iconos,
  headers y los cinco adaptadores y middleware de Cloudflare.
- `npm run format:check`: comprueba el formato Prettier (comillas simples, punto y coma, ancho 100).
- `npm run lint`: ESLint con reglas mínimas de errores; globals de navegador, workers y Node según carpeta.
- `npm run check`: formato → lint → tests → build → validate; se detiene ante el primer fallo.
- `npm run build:pages`: llama a `check`. Sigue siendo el comando configurado en Pages.

La validación dentro de `build:pages` es el bloqueo efectivo del nuevo despliegue: una prueba,
compilación o validación fallida devuelve error. El último despliegue correcto sigue siendo el
anterior. `build` permanece independiente para evitar recursión dentro de `check`.

## GitHub Actions

`.github/workflows/ci.yml` ejecuta `npm ci` y `npm run check` en PRs y pushes a main, con permisos
de solo lectura y sin secretos de producción. El job se llama `verificar`.
La release usa la misma línea de Node y `check` antes de publicar una etiqueta.

Actions y Pages corren independientemente. Subir un YAML no configura protección de ramas ni
obliga a Pages a esperar a Actions. No describir una ejecución remota como comprobada sin verla.

## Configuración externa pendiente de confirmar

La consulta de rulesets desde este entorno devolvió HTTP 403; no se pudo comprobar ni cambiar
la protección remota. En GitHub, Settings → Rules → Rulesets, crear/aplicar a main una regla que requiera PR y el check
`verificar`, incluyendo la política de bypass de administradores. Esto no se modifica mediante
Git push. El build protegido en Pages funciona independientemente de ese ruleset.

Las pruebas locales no acreditan que exista esa protección, ni que Actions esté habilitado, ni
que se haya desplegado el último commit. Esos estados se informan por separado.

## Huecos conocidos

Todavía se usan archivos con node:assert, ejecutados con node --test; Vitest es FGX-003. Formato y lint ya forman parte del bloqueo de CI y Pages. El build todavía no usa Vite: FGX-007 exige copiar los scripts clásicos explícitamente y
validar los archivos de salida antes de pasar a módulos en FGX-005.

## Alcance del análisis estático

Se excluyen vendor, dist, node_modules y .wrangler. Prettier también excluye web/catalog.json.
ESLint comprueba bloques vacíos, variables sin uso, código inalcanzable, claves duplicadas,
finally inseguros y condiciones constantes. Los bucles constantes con salida explícita conservan
el criterio predeterminado de ESLint. Los argumentos finales sin uso se detectan; los parámetros
catch pueden omitirse del análisis cuando solo interesa el flujo de recuperación.
`no-undef` está activa en servidor, funciones, scripts y pruebas; queda desactivada en los scripts
clásicos de web hasta FGX-005. `watchEpisode` está declarada como exportación global para su
consumidor new-episodes.js. Los fallos opcionales ignorados documentan su motivo sin registrar
URLs, tokens ni datos del usuario. El commit de formato está en .git-blame-ignore-revs.
