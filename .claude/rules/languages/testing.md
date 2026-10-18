---
paths:
  - 'tests/**'
---

# Tests

## Estado actual y objetivo

- **Hoy:** cada `tests/*.test.mjs` es un script con `node:assert` que se corre con
  `node tests/x.test.mjs`. Los tests del frontend cargan los scripts de `web/` con `node:vm` y un
  DOM falso hecho a mano. `tests/d1-fixture.mjs` simula D1 con `node:sqlite`. `npm test` usa `node --test tests/*.test.mjs` y descubre todos esos archivos automáticamente.
- **Después de `FGX-003`:** Vitest con dos proyectos.

| Proyecto | Carpeta         | Entorno     | Qué cubre                                                           |
| -------- | --------------- | ----------- | ------------------------------------------------------------------- |
| `client` | `tests/client/` | `happy-dom` | Reproductor, fuentes, subtítulos, series, navegación, modo TV, sync |
| `server` | `tests/server/` | `node`      | Rutas de `/api`, auth, límite de intentos, D1, proxies              |

Fixtures compartidas en `tests/fixtures/` (D1 en memoria, respuestas de proveedores).

## Niveles

| Qué se prueba                                                            | Cómo                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Función pura (parseo de subtítulos, orden de fuentes, match de búsqueda) | Unitario, sin DOM ni red                                              |
| Ruta de `/api`                                                           | Se llama al handler con un `Request` y se verifica la `Response`      |
| Comportamiento de D1 (sesiones, límites, biblioteca)                     | Con la fixture de D1, nunca con un mock de `prepare`                  |
| Proveedor externo                                                        | `fetch` simulado que devuelve respuestas guardadas; nunca red real    |
| Comportamiento de UI                                                     | DOM simulado: se dispara el evento y se verifica lo que ve el usuario |

## Reglas

- Un comportamiento por test, con estructura preparar / ejecutar / verificar.
- Nombres que describen el comportamiento: `devuelve 401 sin sesión`, `conserva el minuto al cambiar
de fuente`.
- Toda lógica nueva del servidor: al menos un caso positivo y uno negativo.
- Todo bug arreglado lleva un test que falla sin el arreglo.
- Los tests no dependen del orden ni de la hora real: tiempos con `now` inyectado o timers falsos.
- Sin red real, sin credenciales reales, sin URLs temporales de proveedores.
- Un test que no puede fallar no sirve: probar que falla rompiendo la línea que cubre.
- No debilitar una aserción para que pase. Si el código está mal, es un hallazgo.
