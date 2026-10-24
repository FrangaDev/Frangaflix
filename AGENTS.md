# Frangaflix

- A partir de ahora, escribir los títulos y las descripciones de los nuevos commits en español, por pedido del usuario.
- Repositorio principal: `Frangallardo30/Frangaflix`, privado, rama `main`.
- Por instrucción del usuario, todos los cambios posteriores deben aplicarse a este repositorio de GitHub y quedar en commits verificables. No usar la copia anterior de Sites como fuente principal ni publicar allí por defecto.
- El destino vigente es Cloudflare Pages. No crear ni publicar proyectos en otras plataformas sin pedido.
- Antes de subir cambios funcionales: ejecutar `npm test`, `npm run build` y `npm run validate` según corresponda.
- `src/client/` es la fuente modular del frontend y `public/` contiene los recursos estáticos; `dist/` se genera y se ignora. Mantener el servicio de Subtitle Cat. Los adaptadores de Netlify fueron retirados en FGX-001; usar únicamente los de Cloudflare Pages.
- Por pedido del usuario, las cuentas usan nombres de usuario y contraseñas, sin registro público. El panel web de administración se asigna a los usuarios verificados indicados por `ADMIN_USERNAME` (por pedido del 18/10/2026: `fran`, `frangallardo` y `franlopez`, separados por coma); `scripts/manage-users.mjs` queda como alternativa de recuperación. D1 sincroniza lista, vistos y progreso; ver `docs/cloudflare-accounts.md`. No activar `ACCOUNTS_ENABLED` antes de migrar la base y crear la primera cuenta.
- Por pedido posterior del usuario (13/10/2026), la red del usuario bloquea FrameXTV: el reproductor propio es principal, sin comprobadores previos que descarten fuentes. Usar /api/frame/\* en Cloudflare Pages para consultas al proveedor; el embed es opcional y requiere acceso directo.
- Por pedido del usuario (18/10/2026), los administradores tienen en el panel de cuenta un interruptor global para desactivar el respaldo de video por FrameXTV y probar la reproducción sin él. El navegador nunca contacta dominios de FrameXTV.
- Mantener modo oscuro, legibilidad en celular, cantidades de temporadas/episodios de fuentes verificadas y prioridad de audio inglés (pedido del 13/10/2026); por pedido posterior del usuario, probar todas las fuentes sin bloquear por idioma ni por comprobaciones previas.
- No guardar credenciales, cookies, archivos personales, videos ni URL temporales de fuentes en Git.
- Por pedido del usuario (17/10/2026), commits y PRs sin firma de IA: sin `Co-Authored-By`, sin "Generated with Claude Code" ni menciones a herramientas de IA.
- Reglas, prácticas, skills y el flujo de Spec-Driven Development están en `.claude/` (índice en `CLAUDE.md`). Cada cambio se registra en `docs/tasks/FGX-nnn.md` y el comportamiento vigente en `docs/specs/`.

- El plan canónico es `docs/reestructuracion.md`. Por pedido del usuario del 23/10/2026, todos los cambios y pruebas van siempre en ramas `experimental/`. No integrar, avanzar ni publicar `main` sin un pedido explícito nuevo del usuario, aunque pasen la CI y las pruebas. Esta regla reemplaza la autorización anterior de publicación tras validar.
- `npm run build:pages` ejecuta `npm run check` (formato → lint → tests → build → validate). Mantener este bloqueo durante la reestructuración.
- Bowler es una excepción al orden general por idioma: en selección manual solo admite fuentes identificadas como inglés o español; los demás proveedores no descartan fuentes por idioma.
- El 20/10/2026 el usuario confirmó que la rama `experimental/continuacion-video` funciona y autorizó integrarla en `main` y publicar una release de las novedades. Conservar la rama y la etiqueta de la release como referencias verificables.

- El usuario autorizó explícitamente integrar Movy (FGX-071 a FGX-075) en main y habilitar allí la recuperación probada en ab988eda. Los cambios y pruebas futuros siguen en experimental y requieren un nuevo pedido para integrarlos.

- En la prueba experimental de navegador primero, el usuario pidió priorizar siempre Movy en Automático, darle más tiempo y buscar alternativas sólo si no consigue fuentes. La selección manual conserva el proveedor elegido.
