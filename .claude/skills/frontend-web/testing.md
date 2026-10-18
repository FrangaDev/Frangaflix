# Verificar el frontend

## Tests automáticos

- Vitest importa los módulos directamente, sin VM ni DOM hecho a mano. Usar happy-dom y
  `tests/helpers/browser.js` para el HTML real, simulando únicamente APIs multimedia/externas.
- Node 22: `npm test`; solo cliente: `npm run test:client`. Disparar eventos de usuario y verificar
  el DOM visible y los contratos, evitando pruebas que solo repitan la implementación.
- `fetch` simulado con respuestas guardadas en `tests/fixtures/`; nunca red real.

## Navegador

- `npm run build` y `npx wrangler@4.151.0 pages dev dist`; abrir con el navegador integrado.
- Las cuentas necesitan D1 local: sin migraciones aplicadas, probar con `ACCOUNTS_ENABLED` en
  `false` o seguir `docs/cloudflare-accounts.md`.
- Recorrer el flujo cambiado, revisar la consola y capturar lo que falle.
- Repetir a 375 px de ancho y, si aplica, en modo TV (**Mi cuenta → Modo TV**).
- El video depende de proveedores externos: una fuente caída no es un bug propio sin evidencia.
