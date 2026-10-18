# Revisión de frontend

Contra `.claude/rules/rules.md`, `rules/languages/javascript.md`, `rules/languages/frontend.md` y
`.claude/practices/practices.md`. Reportar bloqueante / corregir / detalle con `archivo:línea` y
un arreglo.

## Estructura

- Sin globales nuevas (`window.Fx*` o variables compartidas implícitamente entre scripts).
- Después de `FGX-005`: la feature solo importa de `core/`; estado compartido en `store.js`.
- Código legible, sin minificar a mano, funciones chicas.

## Correctitud

- Requests cancelados al cambiar de título, fuente o búsqueda; sin respuestas viejas que pisen el
  estado nuevo.
- Listeners, timers e intervalos que se limpian al salir de la vista o del reproductor.
- Caminos de error del reproductor: fuente caída, manifiesto inválido, subtítulo que no carga.
- `localStorage` dentro de `try/catch`.

## Seguridad

- Texto externo con `textContent` o `esc()` antes de `innerHTML`.
- Nada de URLs de fuentes ni tokens guardados de forma persistente.

## UX

- Estados de carga, vacío y error; textos en español con voseo.
- Usable a 375 px; foco visible y navegación con flechas en modo TV.
- Decisiones de `AGENTS.md` respetadas (sin comprobadores previos, audio inglés primero y Bowler solo inglés/español identificado).

## Tests y verificación

- Test de la lógica nueva en el proyecto `client` (o con el harness de `vm` antes de `FGX-003`).
- Evidencia de que el flujo se recorrió en el navegador para cambios de UI.
