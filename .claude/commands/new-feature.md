---
description: Construir una feature de punta a punta (tarea, plan aprobado, backend y frontend, tests, spec).
argument-hint: <descripción corta de la feature>
---

# /new-feature

Implementar `$ARGUMENTS` siguiendo las convenciones de Frangaflix.

## 1. Entender

- Reformular la feature en una o dos frases y listar los criterios de aceptación.
- Preguntar solo lo que el código, `context/` y `AGENTS.md` no responden.

## 2. Orientarse

- Leer `@rules/rules.md`, `context/architecture.md` y la spec del área en `docs/specs/`.
- Cargar `frontend-web` y/o `backend-cloudflare`. Encontrar la feature más parecida y copiar su forma.

## 3. Abrir la tarea

- Crear `docs/tasks/FGX-<nnn>.md` desde la plantilla (`@practices/spec-driven-development.md`).
  Implementación y Validación quedan vacías.

## 4. Planificar

- Entrar en modo plan; nada de ediciones hasta que el plan esté aprobado.
- Primero backend (migración → validación → ruta → test), después frontend (llamada a la API →
  UI → estados de carga, vacío y error).
- El cambio más chico que cumpla los criterios. Presentarlo con `ExitPlanMode` y esperar.

## 5. Construir

- Crear la rama `fgx-<nnn>-<descripcion>`.
- Implementar siguiendo las skills. Lógica nueva del servidor con test positivo y negativo
  (`rules/languages/testing.md`).
- Para diseñar tests no triviales, correr `test-spec` y después `write-tests`.

## 6. Verificar

- Suite completa con Node 22 (`@rules/rules.md`, Tests y reporte). Arreglar lo que esté en rojo.
- Cambio de UI: recorrer el flujo en el navegador con `npx wrangler@4.151.0 pages dev dist`, a
  ancho de celular y, si aplica, en modo TV. Delegar en `qa-tester` si merece una pasada completa.

## 7. Cerrar

- Completar Implementación y Validación, tildar los criterios, Estado `Hecha`.
- Actualizar o crear la spec en `docs/specs/` y su índice.
- Si cambió la arquitectura, actualizar `.claude/context/architecture.md`; reescribir el
  `.claude/progress/` de la iniciativa (`@rules/workflow.md`).

## 8. Reportar

- Qué cambió, el id de la tarea, los comandos con sus resultados y lo que queda pendiente.
  Publicar los commits conforme a la autorización vigente de `AGENTS.md`.
