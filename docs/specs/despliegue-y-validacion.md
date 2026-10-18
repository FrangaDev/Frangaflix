# Despliegue y validación

## Comandos vigentes

- `.nvmrc`: línea Node 22; mínimo declarado en package.json: 22.16.
- `npm ci`: instala según el lockfile versionado.
- `npm test`: ejecuta las suites activas y el contrato de autenticación/rutas. Tres tests
  históricos fuera de este comando se resuelven en FGX-001, sin perder casos todavía válidos.
- `npm run build`: genera `dist/` con los scripts actuales.
- `npm run validate`: comprueba scripts, recursos, manifest y adaptadores.
- `npm run check`: tests → build → validate; se detiene ante el primer fallo.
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

Todavía se usa el runner de scripts con node:assert; Vitest es FGX-003. Formato y lint se agregan en
FGX-002. El build todavía no usa Vite: FGX-007 exige copiar los scripts clásicos explícitamente y
validar los archivos de salida antes de pasar a módulos en FGX-005.
