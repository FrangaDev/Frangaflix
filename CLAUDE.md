# Frangaflix

@AGENTS.md
@.claude/context/project.md
@.claude/context/architecture.md
@.claude/rules/rules.md
@.claude/rules/workflow.md

## Dónde está cada cosa

- `AGENTS.md`: decisiones y pedidos del usuario que siguen vigentes. Importado arriba.
- `.claude/context/`: contexto estable (qué es el proyecto, arquitectura actual). Importado arriba.
- `.claude/rules/`: reglas duras (`rules.md`, `git.md`, `workflow.md`, `languages/`).
- `.claude/practices/`: convenciones (`practices.md`) y Spec-Driven Development (`spec-driven-development.md`).
- `.claude/plans/`: hoja de ruta por iniciativa (por ejemplo `reestructuracion.md`). Se lee cuando hace falta.
- `.claude/progress/`: estado actual de cada iniciativa. Se lee cuando hace falta.
- `.claude/commands/`: `/new-feature`, `/review-pr`, `/audit`, `/apply-fix`, `/init-context`.
- `.claude/agents/`: `reviewer` (solo lectura) y `qa-tester` (solo escribe tests).
- `.claude/skills/`: `frontend-web`, `backend-cloudflare`, `test-spec`, `write-tests`, `git-commit`.
- `docs/tasks/`: por qué se hizo cada cambio (`FGX-nnn`).
- `docs/specs/`: cómo funciona el sistema hoy.

## Spec-Driven Development

Cada cambio se registra en `docs/tasks/FGX-nnn.md` y el comportamiento vigente en `docs/specs/`.
Leer `.claude/practices/spec-driven-development.md` antes de crear una tarea o una spec, y la spec
del área antes de modificarla.

Detalle de la estructura: `.claude/README.md`.
