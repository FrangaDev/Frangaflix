---
name: write-tests
description: Implementar los tests de una spec de tests de Frangaflix (docs/test-specs/<feature>.md), correr las suites, demostrar que cada test nuevo puede fallar rompiendo el comportamiento que cubre y actualizar el estado de la spec. Usar cuando se pide escribir o implementar tests desde una spec, o después de test-spec. Si no hay spec, correr test-spec primero.
---

# write-tests: implementar, correr, demostrar

Reglas en `.claude/rules/languages/testing.md` (niveles, nombres, fixtures). No inventar patrones si
ya existe uno.

## Pasos

1. **Leer la spec** y tomar los casos en `todo`. Saltear los `open`: necesitan respuesta del
   usuario; listarlos en el reporte.
2. **Agrupar por nivel y archivo.**
   - Hoy: `tests/<área>.test.mjs`, junto a los tests existentes de esa área, con nombre `*.test.mjs` para que `npm test` lo descubra automáticamente.
   - Después de `FGX-003`: `tests/server/<área>.test.js` o `tests/client/<área>.test.js`.
   - `navegador`: no se automatiza; queda como verificación manual en el reporte.
3. **Escribir los tests:**
   - un comportamiento por test, preparar / ejecutar / verificar;
   - el ID del caso en el nombre del test (`AUTH-N03 devuelve 429 en el intento 11`);
   - verificar el resultado exacto que dice la spec (código HTTP, texto, filas en D1).
4. **Correr** la suite completa con Node 22. Todo en verde antes de seguir. Si un test falla
   porque el _código_ está mal, parar: es un hallazgo; reportarlo con el caso que falla, no
   torcer el test para que pase.
5. **Demostrar que cada test nuevo puede fallar** (mutación manual): romper la línea exacta que
   implementa el comportamiento (sacar una validación, invertir una condición, cambiar un límite),
   correr ese archivo, confirmar que el test se pone en rojo y restaurar. Restaurar siempre desde
   una copia y confirmar con `git diff` que solo quedaron los cambios buscados.
   Un test que sigue en verde con la mutación se reescribe.
6. **Actualizar la spec:** estado `new` y nombre del test en cada caso implementado; `covered` en
   los que ya cubría un test existente.
7. **Reportar:** casos implementados, mutaciones corridas y detectadas, bugs encontrados,
   preguntas abiertas.

## Nunca

- Simular `DB.prepare` para probar restricciones, sesiones o atomicidad: usar la fixture de D1.
- Hacer requests reales a proveedores.
- Depender de la hora real o del orden de los tests.
- Debilitar una aserción para que pase.
- Dejar una mutación aplicada: el árbol de trabajo termina solo con los cambios buscados.
