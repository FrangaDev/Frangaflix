---
description: Revisar el diff de trabajo, una rama o un PR contra las reglas y prácticas de Frangaflix.
argument-hint: [número de PR o rama; por defecto, el diff de trabajo]
---

# /review-pr

Revisar `$ARGUMENTS` (por defecto el diff de trabajo, o la rama contra `main`).

Delegar en el agente `reviewer` (`@agents/reviewer.md`); revisar en línea solo si el diff es mínimo.
Cargar la checklist de lo que toca el diff, las dos si toca ambos lados:

- `@skills/frontend-web/code-review.md`
- `@skills/backend-cloudflare/code-review.md`

## Qué revisar

- **Correctitud**: lógica, casos borde, cancelaciones, carreras entre requests, caminos de error.
- **Seguridad**: según `@rules/rules.md` y `rules/languages/security.md`.
- **Tests**: los que corresponden existen, en el nivel correcto, y pueden fallar.
- **Consistencia**: sigue la forma existente y `@practices/practices.md`.
- **Simplicidad**: código muerto, duplicación, complejidad innecesaria.
- **Plan gratuito**: requests por segmento o lecturas de D1 agregadas sin justificar.
- **Docs**: tarea presente y completa; spec actualizada si cambió el comportamiento.

Para una pasada más profunda usar `/audit branch main`. Si el cambio hay que ejecutarlo y no solo
leerlo, usar `qa-tester`.

## Reporte

Agrupado en **bloqueante / corregir / detalle**; cada uno con `archivo:línea`, el problema y un
arreglo concreto. Lo más importante primero, sin elogios.
