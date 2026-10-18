# Despliegue y validación

## Comandos vigentes

- `.nvmrc`: línea Node 22; mínimo declarado en package.json: 22.16.
- `npm ci`: instala según el lockfile versionado.
- `npm test`: Vitest ejecuta los dos proyectos y falla si no encuentra pruebas.
- `npm run test:client`: `tests/client/**/*.test.js` con happy-dom.
- `npm run test:server`: `tests/server/**/*.test.js` con Node.
- `npm run test:watch`: modo interactivo de Vitest.
- `npm run build`: `scripts/build.mjs` copia `web/` a `dist/`.
- `npm run validate`: `scripts/validate.mjs` comprueba scripts, recursos, manifest, iconos,
  headers y la entrada única de Cloudflare; rechaza adaptadores antiguos que queden en functions/api.
- `npm run format:check`: comprueba el formato Prettier (comillas simples, punto y coma, ancho 100).
- `npm run lint`: ESLint con reglas mínimas de errores; globals de navegador, workers y Node según carpeta.
- `npm run check`: formato → lint → tests → build → validate; se detiene ante el primer fallo.
- `npm run build:pages`: llama a `check`. Sigue siendo el comando configurado en Pages.

La validación dentro de `build:pages` es el bloqueo efectivo del nuevo despliegue: una prueba,
compilación o validación fallida devuelve error. El último despliegue correcto sigue siendo el
anterior. `build` permanece independiente para evitar recursión dentro de `check`.

## GitHub Actions

`.github/workflows/ci.yml` ejecuta npm ci → formato → lint → test:server → test:client → build →
validate en pasos separados en PRs y pushes a main, con permisos de solo lectura y sin secretos
de producción. El job se llama `verificar`.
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

Las aserciones heredadas de node:assert se ejecutan dentro de describe/it de Vitest. Formato y lint forman parte del bloqueo de CI y Pages. El build todavía no usa Vite: FGX-007 exige copiar los scripts clásicos explícitamente y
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

## Entornos de prueba

Vitest y happy-dom son dependencias de desarrollo con versiones fijas. Vite es una dependencia
transitiva del runner; no modifica el build de producción ni convierte los scripts a módulos.
Los scripts clásicos se siguen cargando mediante VM. play-action y las nuevas pruebas de estado
usan elementos DOM reales; los simuladores de video, Cast y D1 conservan sus contratos específicos.
Las pruebas mixtas de sincronización, descargas, OpenSubtitles y resume se ejecutan en server:
comparan cliente y API usando Request nativo y SQLite. No se debilitan las restricciones de origen
para acomodarlas al navegador simulado. Cada archivo se aísla; fetch no simulado lanza error y al
terminar cada caso se restauran globals, mocks y timers. No se accede a proveedores reales.
Las fixtures de D1 están en tests/fixtures y usan base en memoria.
