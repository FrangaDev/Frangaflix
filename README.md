# Frangaflix

Catálogo y reproductor personal con cuentas privadas, biblioteca sincronizada, subtítulos y Cast.

- Producción: https://frangaflix.pages.dev/
- Código del frontend: `web/`; APIs: `server/`; adaptadores: `functions/api/`.
- Las ramas de reestructuración se unificaron en el [plan canónico](docs/reestructuracion.md).
  FGX-001 está completada; FGX-002 a FGX-005 y FGX-007 siguen pendientes.

## Desarrollo y comprobación

Requiere Node 22.16 o posterior. `.nvmrc` selecciona la línea 22.

```bash
nvm use
npm ci
npm run check
```

`npm test` descubre todos los archivos `tests/*.test.mjs` con el runner nativo de Node.
`check` ejecuta esas pruebas, genera `dist/` y valida sus recursos. La configuración actual
de Pages sigue siendo `npm run build:pages` y salida `dist`. Ese comando llama al mismo `check`:
si falla una prueba o la validación, el build termina con error y no se genera un despliegue válido.

```bash
npm run build
npx wrangler@4.151.0 pages dev dist
```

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
