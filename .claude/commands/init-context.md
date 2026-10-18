---
description: Regenerar .claude/context/ desde el código y sembrar docs/specs con las specs iniciales.
argument-hint: [archivo de contexto a regenerar: project | architecture; vacío para todo]
---

# /init-context

## Fuentes (en este orden de confianza)

1. El código: `web/` o `src/client/`, `server/` o `src/server/`, `functions/`, `migrations/`,
   `package.json`, `wrangler.jsonc`.
2. `docs/*.md`, `.claude/progress/*.md`, `.claude/plans/*.md`, `AGENTS.md`, `git log` reciente.
3. Los `.claude/context/*.md` existentes.

Si una nota y el código no coinciden, gana el código; decirlo en el resumen.

## Contexto (`.claude/context/`)

- `project.md`: qué es, dónde corre, servicios externos, límites y estado. Cambiar solo lo que las
  fuentes contradicen.
- `architecture.md`: la arquitectura como está hoy (carpetas, frontend, rutas de API, auth, D1,
  cómo correr y verificar). Sacar notas desactualizadas una vez corregidas.
- En español. Lo desconocido como `TODO:` corto, nunca inventado.
- No tocar `rules/`, `practices/`, `skills/`, `commands/` ni `agents/`.

## Specs (`docs/specs/`)

- Crear solo lo que falta. Nunca sobrescribir una tarea, spec o índice existente.
- Si `docs/specs/` solo tiene el índice, escribir las specs iniciales
  (`@practices/spec-driven-development.md`):
  - divididas por dominio o flujo, primero las áreas más usadas y frágiles (reproducción y fuentes,
    cuentas y sesiones, Cast, subtítulos);
  - las reglas del servidor en la spec del backend; las del flujo de UI enlazan a esas;
  - solo lo que el código confirma; lo que no está claro se dice como tal;
  - cada spec en el índice `docs/specs/README.md`.
- La documentación existente en `docs/*.md` se enlaza desde el índice; migrarla a `docs/specs/` es
  opcional y se hace sin perder contenido.
- `docs/tasks/` no se rellena hacia atrás: las tareas salen de pedidos reales.

## Alcance

Si `$ARGUMENTS` nombra un archivo de contexto, regenerar solo ese y saltear las specs.

## Después

Por archivo: qué se escribió o cambió, qué quedó igual, los `TODO:` y cualquier nota que
contradijera al código.
