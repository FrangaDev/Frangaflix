# Verificar el frontend

## Tests automáticos

- **Hoy:** los tests cargan los scripts de `web/` con `node:vm` y un DOM falso definido en cada
  archivo (ver `tests/player.test.mjs`). Correr con Node 22: `npm test`.
- **Después de `FGX-003`:** proyecto `client` de Vitest con `happy-dom`
  (`npm run test:client`). Se dispara el evento como lo haría el usuario y se verifica lo que se
  ve en el DOM, no variables internas.
- `fetch` simulado con respuestas guardadas en `tests/fixtures/`; nunca red real.

## Navegador

- `npm run build` y `npx wrangler@4.151.0 pages dev dist`; abrir con el navegador integrado.
- Las cuentas necesitan D1 local: sin migraciones aplicadas, probar con `ACCOUNTS_ENABLED` en
  `false` o seguir `docs/cloudflare-accounts.md`.
- Recorrer el flujo cambiado, revisar la consola y capturar lo que falle.
- Repetir a 375 px de ancho y, si aplica, en modo TV (**Mi cuenta → Modo TV**).
- El video depende de proveedores externos: una fuente caída no es un bug propio sin evidencia.
