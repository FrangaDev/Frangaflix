# Despliegue y validación

## Comandos vigentes

- `.nvmrc`: línea Node 22; mínimo declarado en package.json: 22.16.
- `npm ci`: instala según el lockfile versionado.
- `npm test`: Vitest ejecuta los dos proyectos y falla si no encuentra pruebas.
- `npm run test:client`: `tests/client/**/*.test.js` con happy-dom.
- `npm run test:server`: `tests/server/**/*.test.js` con Node.
- `npm run test:watch`: modo interactivo de Vitest.
- `npm run build`: `scripts/build.mjs` invoca Vite 8.3.4 con vite.config.js; genera dist desde src/client y public.
- `npm run validate`: `scripts/validate.mjs` comprueba entrada modular única, chunks, bytes de recursos públicos, referencias HTML/CSS, manifest, iconos,
  headers y la entrada única de Cloudflare; rechaza adaptadores antiguos que queden en functions/api.
- `npm run format:check`: comprueba el formato Prettier (comillas simples, punto y coma, ancho 100).
- `npm run lint`: ESLint con reglas mínimas de errores; globals de navegador, workers y Node según carpeta.
- `npm run check`: formato → lint → tests → build → validate; se detiene ante el primer fallo.
- `npm run build:pages`: llama a `check`. Sigue siendo el comando configurado en Pages.

La validación dentro de `build:pages` es el bloqueo efectivo del nuevo despliegue: una prueba,
compilación o validación fallida devuelve error. El último despliegue correcto sigue siendo el
anterior. `build` permanece independiente para evitar recursión dentro de `check`.

## GitHub Actions

`wrangler.jsonc` declara `env.preview` con el mismo binding D1 `frangaflix-users` y
administradores de producción (FGX-036). Los despliegues nuevos de ramas aceptan las
cuentas habituales. Los cambios de configuración exigen reconstruir la rama; la URL
de un despliegue previo mantiene su configuración. El alias de rama apunta a la nueva versión.

`.github/workflows/ci.yml` ejecuta npm ci → formato → lint → test:server → test:client → build →
validate en pasos separados en PRs y pushes a main, con permisos de solo lectura y sin secretos
de producción. El job se llama `verificar`.
El workflow de release se activa al subir una etiqueta `v*` o por ejecución manual con una
etiqueta existente. Comprueba que la versión de package.json coincida, exige
`docs/releases/<etiqueta>.md`, ejecuta `npm run check` con Node 22 y publica la release
con esas notas. Si la release ya existe, la conserva. Subir la etiqueta activa el workflow;
no acredita por sí solo que haya terminado ni que la release esté publicada.

Actions y Pages corren independientemente. Subir un YAML no configura protección de ramas ni
obliga a Pages a esperar a Actions. No describir una ejecución remota como comprobada sin verla.

## Configuración externa pendiente de confirmar

La consulta de rulesets desde este entorno devolvió HTTP 403; no se pudo comprobar ni cambiar
la protección remota. En GitHub, Settings → Rules → Rulesets, crear/aplicar a main una regla que requiera PR y el check
`verificar`, incluyendo la política de bypass de administradores. Esto no se modifica mediante
Git push. El build protegido en Pages funciona independientemente de ese ruleset.

Las pruebas locales no acreditan que exista esa protección, ni que Actions esté habilitado, ni
que se haya desplegado el último commit. Esos estados se informan por separado.

## Análisis estático y pruebas

Se excluyen vendor, dist, node_modules y .wrangler. Prettier excluye public/catalog.json.
ESLint activa no-undef en frontend, servidor, scripts y pruebas, y prohíbe imports entre features.
Las funcionalidades se conectan desde main mediante contratos explícitos.

Vitest importa módulos directamente, sin VM ni DOM hecho a mano. happy-dom usa el HTML real;
los dobles de video, HLS, Cast, almacenamiento bloqueado y D1 conservan sus contratos específicos.
Las pruebas mixtas usan Request nativo y SQLite. Fetch no simulado falla; se restauran mocks,
globals y timers. No se hacen consultas reales a proveedores.

## Build modular de Vite

- Raíz src/client, recursos public, dist limpio, assetsInlineLimit=0 y target es2022.
- index.html carga una sola entrada main.js. Vite empaqueta imports y estilos con hash.
- El HLS vendorizado mantiene su URL y licencia; main espera su carga antes de inicializar.
- validateFrontend comprueba entrada única tipo module, concordancia con .vite/manifest.json,
  chunks/imports presentes y no vacíos, recursos públicos byte por byte y referencias HTML/CSS.
- validate verifica además sintaxis del bundle, headers y entrada única Pages.
- SW mantiene su comportamiento: no cachea páginas autenticadas ni videos. No se modifican
  bindings, métodos de API, cookie, D1 ni claves de almacenamiento.
- FGX-005 conserva 56 pruebas y 895 aserciones heredadas, y agrega dos pruebas de aislamiento:
  58 pruebas en 34 archivos. Los siete contratos de build ahora validan módulos y recursos públicos;
  el caso de orden clásico se transforma en rechazo de entradas duplicadas.

## Revertir FGX-005

Referencia previa: **2ada3de**. La migración tiene commits separados para backend, core y features,
seguidos por integración y documentación. Para deshacerla, crear una rama, revertir esos commits
completos del último al primero y ejecutar npm ci y npm run check con Node 22. Integrar mediante
avance normal; nunca reset ni force-push. Pages permite restaurar temporalmente la implementación
anterior comprobando su hash. No hay migraciones que revertir ni datos que borrar.

## Revertir FGX-007

El commit anterior a Vite es **12a6793** (merge de harness en main), con Hono y todas las mejoras
anteriores conservadas.

Para revertir código, crear una rama desde main, localizar el commit de FGX-007 con
`git log --oneline --grep='Incorporar Vite preservando los scripts clásicos'` y ejecutar
`git revert <hash-del-commit-FGX-007>`. Ejecutar npm ci y npm run check con Node 22 antes de integrar
la reversión mediante avance normal de main. No usar reset ni force-push.

Para una recuperación inmediata desde Cloudflare Pages, volver a desplegar/restaurar la última
implementación correcta anterior a FGX-007 (comprobar su hash; la referencia previa es 12a6793).
La reversión en Git evita que un push posterior vuelva a desplegar Vite involuntariamente.
La base D1 no cambió; no se revierten migraciones ni datos. Los resultados locales no acreditan
que la implementación remota ya se haya publicado ni que una restauración se haya ejecutado.

## Administración

La entrada /admin/ comprueba la sesión y el rol antes de montar el panel. Los recursos públicos no contienen estadísticas ni credenciales. Las consultas y escrituras se autorizan en el servidor. El directorio muestra tiempo, días con reproducción, errores y consumo estimado de los últimos 30 días. La evolución individual se consulta al abrir el gráfico. Las conexiones recientes se estiman por actividad de sesión de los últimos 90 segundos.

El alta utiliza el formulario de Usuarios. Deshabilitar cierra las sesiones y conserva los datos para una reactivación. El límite simultáneo y los GB mensuales son independientes por usuario. Cero significa sin límite. La cuota usa el mes calendario de Argentina y los datos estimados por el reproductor. El máximo por archivo sigue siendo global. No se requiere una migración adicional en instalaciones con las tablas de FGX-144.
