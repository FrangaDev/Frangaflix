---
name: test-spec
description: Diseñar los casos de prueba de una feature de Frangaflix ANTES de escribir tests — casos felices, límites, negativos, borde y de estado con IDs, usando particiones de equivalencia, valores límite, tablas de decisión y transiciones de estado. Usar cuando se pide especificar, planificar o diseñar tests, o encontrar casos borde. Produce docs/test-specs/<feature>.md. No escribe código de test (eso es write-tests).
---

# test-spec: primero los casos

Salida: `docs/test-specs/<feature>.md`. Seguir `.claude/rules/languages/testing.md` (niveles,
nombres); no repetirlo ni contradecirlo.

## Pasos

1. **Fijar qué se prueba.** Leer el código (ruta → validación → lógica → D1, o evento → estado →
   DOM). Anotar en el encabezado: puntos de entrada, entradas, salidas, efectos (filas escritas,
   cookies, requests al proveedor) y los errores que puede devolver.
2. **Leer lo que existe.** Tests actuales de ese código y bugs recientes en `git log` y
   `CHANGELOG.md`. Cada bug pasado es al menos un caso.
3. **Derivar casos con las técnicas** de `references/techniques.md`, en este orden:
   - particiones de equivalencia de cada entrada (clases válidas e inválidas);
   - valores límite de cada límite (mín-1, mín, mín+1, …, máx+1);
   - tabla de decisión cuando se combinan 2 o más condiciones (sesión × admin × cuenta activa…);
   - transiciones de estado cuando importa el orden (cambiar de fuente durante la carga, logout
     con sync pendiente);
   - las checklists de `references/checklists.md`.
4. **Asignar nivel** a cada caso: `client`, `server` o `navegador` (manual).
5. **Escribir la spec** desde `templates/spec.md`. Una fila por caso: ID, tipo, nivel, entrada,
   resultado esperado (código HTTP exacto, texto visible, filas en D1), estado `todo`.
   Resultados observables y concretos: "401 `{error}`", "se muestra 'Probá otra fuente'", nunca
   "funciona" o "maneja el error".
6. **Cruzar con los tests existentes.** Marcar `covered` los casos ya cubiertos, con el nombre del
   test; listar tests que no corresponden a ningún caso.
7. **Reportar**: cantidad por tipo, huecos y los casos cuyo comportamiento esperado _no está claro
   en el código_: son preguntas, nunca suposiciones.

## Calidad mínima

- Cada entrada tiene al menos una clase inválida y sus límites cubiertos.
- Cada error que el código puede devolver tiene un caso que lo dispara.
- Cada límite del código (longitudes, intentos, timeouts, tamaños) tiene tres casos de borde.
- Si el código no define el comportamiento, la spec lo registra como **pregunta abierta**.
