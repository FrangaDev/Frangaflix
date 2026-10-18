# Frangaflix

Catálogo y reproductor personal con cuentas privadas, biblioteca sincronizada, subtítulos y Cast.

- Producción: https://frangaflix.pages.dev/
- Código del frontend: `src/client/`; recursos: `public/`; APIs y router Hono: `src/server/`; entrada única Pages: `functions/api/[[path]].js`.
- Las ramas de reestructuración se unificaron en el [plan canónico](docs/reestructuracion.md).
  FGX-001 a FGX-004 y FGX-007 están completadas; FGX-005 sigue pendiente.

## Desarrollo y comprobación

Requiere Node 22.16 o posterior. `.nvmrc` selecciona la línea 22.

```bash
nvm use
npm ci
npm run check
```

`npm test` ejecuta los proyectos Vitest `client` (happy-dom) y `server` (Node).
Las APIs y las integraciones con D1/Request se prueban en `tests/server/`; el frontend en
`tests/client/`. La fixture D1 usa SQLite en memoria, sin datos de producción.

```bash
npm run test:client   # navegador simulado
npm run test:server   # APIs e integraciones
npm run test:watch    # modo interactivo de Vitest
```

`check` verifica formato y lint, ejecuta ambos proyectos, genera `dist/` y valida sus recursos. La configuración actual
de Pages sigue siendo `npm run build:pages` y salida `dist`. Ese comando llama al mismo `check`:
si falla una prueba o la validación, el build termina con error y no se genera un despliegue válido.

```bash
npm run build
npx wrangler@4.151.0 pages dev dist
```

`npm run build` usa Vite con raíz en `src/client/`. Compila la entrada modular única
`main.js` y los estilos, y conserva los recursos de `public/`. Las features se componen mediante
contratos explícitos, sin objetos globales de la aplicación ni imports entre funcionalidades.
`npm run validate` verifica la entrada, los chunks y sus referencias, los recursos públicos byte
por byte y las referencias de HTML/CSS. Ver [build y reversión](docs/specs/despliegue-y-validacion.md).

Las cuentas requieren D1 local y sus migraciones: [configuración](docs/cloudflare-accounts.md).
No usar el binding de producción para pruebas de escritura.

## Contratos y trabajo pendiente

- [API y autenticación](docs/specs/api-y-autenticacion.md): acceso por cookie, pases Cast y métodos.
- [Fuentes](docs/specs/fuentes.md): prioridad de inglés, Bowler manual y filtro inglés/español.
- [Despliegue y CI](docs/specs/despliegue-y-validacion.md): qué valida el build y qué requiere
  configuración externa en GitHub.
- [Índice de especificaciones](docs/specs/README.md) y [tareas](docs/tasks/).
- El destino de despliegue es Cloudflare Pages. FGX-001 retiró los adaptadores de la plataforma
  anterior conservando las pruebas de Subtitle Cat y los headers de seguridad.

## Validación externa

La disponibilidad de videos y subtítulos depende de terceros. Las pruebas locales no confirman
reproducción física en un Chromecast/Mi Box ni disponibilidad permanente de un proveedor.

## Formato y análisis del código

`npm run format` aplica Prettier y `npm run format:check` comprueba el formato.
`npm run lint` detecta errores con ESLint. `npm run check` ejecuta ambos controles antes de las
pruebas, el build y la validación de Cloudflare; Pages utiliza ese mismo bloqueo.
Las herramientas son dependencias de desarrollo con versiones fijas y no se envían al navegador.

Para consultar la autoría sin el commit de formato masivo, ejecutar una vez:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```
