# Estructura de `.claude/`

Harness del proyecto para trabajar con agentes y con Spec-Driven Development. Adaptado del harness
del TPP (AdsoLab) al stack de Frangaflix: frontend web sin framework, funciones en Cloudflare Pages,
D1 y, como objetivo, Vite + Hono + Vitest.

| Carpeta             | Contenido                                                                                                | Se carga                   |
| ------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------- |
| `context/`          | Contexto estable: qué es el proyecto (`project.md`) y la arquitectura actual (`architecture.md`).        | Siempre, desde `CLAUDE.md` |
| `rules/rules.md`    | Reglas duras. Romper una es un hallazgo bloqueante.                                                      | Siempre                    |
| `rules/workflow.md` | Cómo mantener `context/`, `plans/` y `progress/`.                                                        | Siempre                    |
| `rules/git.md`      | Commits, ramas y PRs.                                                                                    | Cuando se trabaja con git  |
| `rules/languages/`  | Reglas por área (`javascript`, `frontend`, `api`, `security`, `testing`), algunas acotadas con `paths:`. | Por ruta o a pedido        |
| `practices/`        | Convenciones más blandas (`practices.md`) y el flujo SDD (`spec-driven-development.md`).                 | A pedido                   |
| `plans/`            | Qué falta hacer, por iniciativa.                                                                         | A pedido                   |
| `progress/`         | Qué está hecho y qué sigue en curso, por iniciativa.                                                     | A pedido                   |
| `commands/`         | `/new-feature`, `/review-pr`, `/audit`, `/apply-fix`, `/init-context`.                                   | Al invocarlos              |
| `agents/`           | `reviewer` (solo lectura) y `qa-tester` (solo escribe tests).                                            | Al delegar                 |
| `skills/`           | `frontend-web`, `backend-cloudflare`, `test-spec`, `write-tests`, `git-commit`.                          | Por descripción            |

## Convenciones

- Todo el harness está en español. Los nombres de código, rutas y comandos siguen en inglés.
- `context/` describe el estado **actual** del código. Cuando la reestructuración avance, se
  actualiza; el estado objetivo vive en `plans/reestructuracion.md`.
- `plans/` y `progress/` no se cargan solos para no inflar cada sesión.
- A diferencia del TPP, `.claude/` y `docs/` **sí se versionan** en este repositorio.

## Spec-Driven Development

- `docs/tasks/FGX-nnn.md`: por qué se hizo cada cambio. Una tarea por pedido, corrección o feature.
- `docs/specs/`: cómo funciona el sistema hoy. Se reescribe cuando cambia el comportamiento.

Ver `practices/spec-driven-development.md`.

## Qué quedó afuera a propósito

- Skills de Angular, Flask y escritura académica del TPP: no aplican a este stack.
- `/new-paper` e `/init-dip`: reemplazado por `/init-context`, adaptado a un solo repositorio.
- Skills genéricas que ya están instaladas globalmente (find-bugs, clean-code, TDD, brainstorming).
