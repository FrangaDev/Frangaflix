---
paths:
  - '**/*.js'
  - '**/*.mjs'
---

# JavaScript

Aplica a todo el código, cliente y servidor. Excepción: `web/vendor/` (código de terceros, no se toca).

## Estilo

- `const` por defecto, `let` cuando hace falta; nunca `var`.
- Código legible y formateado por Prettier. Prohibido minificar a mano o encadenar sentencias en
  una línea para "ahorrar espacio".
- Funciones chicas con una sola responsabilidad; anidamiento de 3 niveles como máximo.
- Nombres en inglés, `camelCase` para variables y funciones, `UPPER_SNAKE_CASE` para constantes de
  configuración. Nombres que digan qué son: nada de `x`, `t2` o `fn` fuera de callbacks triviales.
- `async/await` en vez de cadenas de `.then()`.
- Constantes con nombre para tiempos, límites y tamaños (`MEDIA_TIMEOUT_MS`, no `50000`).

## Módulos

- Código nuevo en ES modules con `import`/`export` explícitos.
- Mientras existan los scripts clásicos de `web/`: no agregar variables nuevas de nivel superior que
  otros scripts usen implícitamente, ni objetos `window.Fx*` nuevos. Si hace falta compartir algo,
  dejarlo anotado para `FGX-005`.
- Un archivo exporta una sola responsabilidad. Nada de módulos "utils" que crecen sin límite.

## Tipos

- Archivos nuevos o reescritos llevan `// @ts-check` y JSDoc en las funciones exportadas
  (`@param`, `@returns`). Los tipos compartidos se declaran con `@typedef` en el módulo dueño.

## Errores

- Nada de `catch {}` vacío. Manejar el error, propagarlo o registrarlo con contexto
  (`console.warn('[cast] no se pudo cargar el subtítulo', error)`).
- `AbortError` de un `fetch` cancelado a propósito no es un error: se ignora de forma explícita.
- Toda llamada de red tiene timeout (`AbortSignal.timeout`) y combina la señal de cancelación del
  llamador cuando existe (`AbortSignal.any`).
