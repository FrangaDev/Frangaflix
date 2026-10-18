# Frangaflix

- A partir de ahora, escribir los títulos y las descripciones de los nuevos commits en español, por pedido del usuario.
- Repositorio principal: `Frangallardo30/Frangaflix`, privado, rama `main`.
- Por instrucción del usuario, todos los cambios posteriores deben aplicarse a este repositorio de GitHub y quedar en commits verificables. No usar la copia anterior de Sites como fuente principal ni publicar allí por defecto.
- El usuario hará la primera importación a Netlify. No crear ni publicar un proyecto de Netlify sin que lo solicite.
- Antes de subir cambios funcionales: ejecutar `npm test`, `npm run build` y `npm run validate` según corresponda.
- `web/` es la fuente del frontend; `dist/` se genera y se ignora. Mantener el servicio de Subtitle Cat. El adaptador de Netlify se conserva hasta su retirada controlada en FGX-001, autorizada al iniciar el plan de reestructuración.
- Por pedido del usuario, las cuentas usan nombres de usuario y contraseñas, sin registro público. El panel web de administración se asigna al usuario verificado indicado por `ADMIN_USERNAME` (actualmente `fran`); `scripts/manage-users.mjs` queda como alternativa de recuperación. D1 sincroniza lista, vistos y progreso; ver `docs/cloudflare-accounts.md`. No activar `ACCOUNTS_ENABLED` antes de migrar la base y crear la primera cuenta.
- Por pedido posterior del usuario (13/10/2026), la red del usuario bloquea FrameXTV: el reproductor propio es principal, sin comprobadores previos que descarten fuentes. Usar /api/frame/* en Netlify para consultas al proveedor; el embed es opcional y requiere acceso directo.
- Mantener modo oscuro, legibilidad en celular, cantidades de temporadas/episodios de fuentes verificadas y prioridad de audio inglés (pedido del 13/10/2026); por pedido posterior del usuario, probar todas las fuentes sin bloquear por idioma ni por comprobaciones previas.
- No guardar credenciales, cookies, archivos personales, videos ni URL temporales de fuentes en Git.
- Por pedido del usuario (17/10/2026), commits y PRs sin firma de IA: sin `Co-Authored-By`, sin "Generated with Claude Code" ni menciones a herramientas de IA.
- Reglas, prácticas, skills y el flujo de Spec-Driven Development están en `.claude/` (índice en `CLAUDE.md`). Cada cambio se registra en `docs/tasks/FGX-nnn.md` y el comportamiento vigente en `docs/specs/`.

- El plan canónico es `docs/reestructuracion.md`. Construir cambios en ramas FGX; la publicación en `main` sigue autorizada tras validar, sin crear commits directamente sobre esa rama. Usar PR cuando el acceso a GitHub lo permita; si no, registrar la limitación y publicar únicamente un avance fast-forward verificado.
- `npm run build:pages` ejecuta `npm run check` (tests → build → validate). Mantener este bloqueo durante la reestructuración.
- Bowler es una excepción al orden general por idioma: en selección manual solo admite fuentes identificadas como inglés o español; los demás proveedores no descartan fuentes por idioma.
