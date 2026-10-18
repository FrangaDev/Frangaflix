---
description: Cómo nos gusta trabajar en Frangaflix; convenciones más blandas que rules/. Desviarse es, como mucho, un detalle menor.
---

# Prácticas

## Estilo de código

- Código que se explica solo; el comentario es el último recurso. Imitar el archivo que se toca.
- Reusar lo que existe (`esc`, `normalize`, la fixture de D1, los helpers de respuesta) antes de
  crear algo nuevo.
- Una feature nueva copia la forma de la más parecida que ya existe.

## Comentarios

- En español, una línea, solo el porqué que no es obvio (un límite del proveedor, un caso de un
  navegador de TV). Sin código comentado ni banners de sección.

## Nombres

- Archivos en `kebab-case` (`subtitle-match.js`). Funciones y variables en `camelCase`.
- Tests: frase que describe el comportamiento esperado.

## Errores y UX

- Mensajes al usuario en español, claros y con una acción posible ("probá otra fuente").
- Un error de un proveedor nunca deja la pantalla en blanco: se muestra y se ofrece alternativa.

## Rendimiento

- Medir antes de optimizar.
- Cuidar los requests por segmento de video y las lecturas de D1: son el límite real del plan
  gratuito.
- Listas largas (proveedores, episodios) sin recalcular todo en cada evento.

## Documentación

- `docs/specs/` se reescribe cuando cambia el comportamiento; `docs/tasks/` registra por qué
  (`spec-driven-development.md`).
- `.claude/context/` cuando cambia la arquitectura; `.claude/progress/` para el estado de la
  iniciativa (`rules/workflow.md`).
- `CHANGELOG.md` y `docs/releases/` solo al preparar una versión.

## Pull requests

- Chicos, de un solo propósito, con el id de la tarea en el título.
- Descripción: qué cambió, por qué, cómo verificarlo y qué falta.
- Revisarlo con `/review-pr` antes de pedir revisión.

## Definición de terminado

- Criterios de aceptación cumplidos, suite en verde y reportada, sin código muerto ni
  `console.log` sueltos.
- Tarea en `Hecha` con Implementación y Validación completas; spec del área actualizada.
- Si cambió la UI: verificado en el navegador, en celular y, si aplica, en modo TV.
