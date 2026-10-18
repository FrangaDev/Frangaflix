---
description: Reglas no negociables de Frangaflix (frontend, funciones y D1). Leer antes de escribir o revisar código.
---

# Reglas

Restricciones duras. Romper una es un hallazgo bloqueante. El detalle por área está en
`rules/languages/` y `rules/git.md`; este archivo no lo repite.

## Seguridad

- Las rutas de proveedores exigen cookie de sesión cuando `ACCOUNTS_ENABLED` es `true`.
  Cast media/subtitle exigen pase firmado, no la cookie de la TV; su OPTIONS es público. Login
  no exige sesión previa. El contrato exacto es `docs/specs/api-y-autenticacion.md`.
- Los proxies (`/api/frame`, `/api/cast`, subtítulos) solo aceptan destinos en lista blanca: origen,
  ruta, parámetros y longitud. Nunca reenviar una URL arbitraria que venga del cliente.
- D1 solo con consultas preparadas (`prepare(...).bind(...)`); nunca SQL armado con concatenación.
- Nada de texto interno de excepciones ni stack traces hacia el cliente.
- Texto externo o del usuario en el DOM: `textContent`, o `esc()` antes de `innerHTML`.
- No guardar en Git credenciales, cookies, tokens, hashes de contraseñas, archivos personales,
  videos ni URLs temporales de fuentes.

## Git

- Trabajar en una rama; nunca commitear directo a `main`.
- Nunca hacer force-push a una rama compartida. No mergear con la CI en rojo.
- Commitear y publicar según la autorización vigente de `AGENTS.md`: los cambios pedidos ya
  autorizan sus commits verificables. No crear commits directamente sobre main. Mensajes y PRs:
  `rules/git.md`.

## Código

- Código legible: nada de minificar a mano. El build minifica.
- Fallar de forma explícita: nada de `catch {}` vacío. Si un error se ignora a propósito, se
  registra con contexto y un comentario dice por qué.
- No romper comportamiento existente: antes de cambiar una pieza compartida (`app.js`, `core/`,
  `server/account-auth.js`, `frame.js`) revisar todos los que la usan.
- Dependencias nuevas con motivo explícito en el PR. Preferir lo que ya está en el stack.
- Respetar las decisiones vigentes de `AGENTS.md` (fuentes sin filtros previos, prioridad de audio
  inglés, modo oscuro, legibilidad en celular, cuentas sin registro público).

## Tests y reporte

- Un cambio termina con la suite completa, con Node 22:
  - hoy: `npm test`, más `npm run build` y `npm run validate` si se tocó el frontend o los scripts;
  - después de `FGX-003`: `npm test` (Vitest, `client` y `server`) y `npm run build`.
- Reportar siempre el comando, los resultados y el nombre de lo que falló. Nunca dar por terminado
  algo con la suite en rojo.
- Lógica nueva en el servidor lleva al menos un test positivo y uno negativo.
- Si no se puede correr nada (ajuste visual), decirlo y reportar la verificación en el navegador.

## Deploy y plataforma

- El destino es Cloudflare Pages. No crear ni publicar proyectos en otras plataformas sin pedido.
- Mantenerse dentro del plan gratuito: un cambio que agregue requests por segmento de video o
  lecturas de D1 por request lo justifica en la tarea.
- No activar `ACCOUNTS_ENABLED` en un entorno sin migraciones aplicadas y sin una cuenta creada.

## D1 y migraciones

- Todo cambio de esquema es una migración nueva en `migrations/` (`NNNN_descripcion.sql`).
- Nunca editar una migración que ya está en `main`.
- Las migraciones son aditivas o tienen un plan de vuelta atrás escrito en la tarea.
