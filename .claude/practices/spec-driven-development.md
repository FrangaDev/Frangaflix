---
description: Cómo registramos cambios y documentamos comportamiento: tareas en docs/tasks/ y specs en docs/specs/. Leer antes de crear una tarea o una spec.
---

# Spec-Driven Development

Dos tipos de Markdown, versionados junto al código, y Git como historial.

- **`docs/tasks/`**: por qué se hizo un cambio. Un archivo por pedido, corrección, bug o feature.
  Las tareas terminadas quedan como registro histórico.
- **`docs/specs/`**: cómo funciona el sistema **hoy**. Solo el comportamiento vigente, nunca la
  secuencia de cambios que lo produjo.

Una tarea responde _¿por qué cambió esto?_ y no se reescribe una vez hecha; una spec responde
_¿cómo funciona esto ahora?_ y se reescribe cada vez que el comportamiento cambia.

## Dónde viven

En este repositorio, versionados (a diferencia del TPP, donde `docs/` quedaba local).

| Carpeta       | Prefijo | Qué describe                                                                   |
| ------------- | ------- | ------------------------------------------------------------------------------ |
| `docs/tasks/` | `FGX`   | Cambios de frontend, backend, CI o infraestructura                             |
| `docs/specs/` |         | Flujos de usuario, reglas de negocio, rutas de API, validaciones, persistencia |

Una regla se escribe una sola vez: la spec del backend tiene la regla y la del flujo de UI la
enlaza en vez de repetirla.

La documentación existente en `docs/*.md` (cuentas, Cast, recuperación de proveedores, sagas,
subtítulos) funciona como spec hasta que se migre; el índice de `docs/specs/README.md` la enlaza.

## Relación con `.claude/plans` y `.claude/progress`

Son notas de trabajo (hoja de ruta y estado, ver `rules/workflow.md`). `docs/` es el registro
formal. Cuando un punto del plan se vuelve trabajo real, tiene tarea; cuando se entrega, la spec lo
refleja y `progress/` solo guarda lo que sigue en curso.

## Tareas

Un archivo por tarea, `FGX-<nnn>.md`, con el siguiente número libre. Copiar
`docs/tasks/TEMPLATE.md`:

```markdown
# Título de la tarea

## Estado

Pendiente

## Pedido

## Criterios de aceptación

- [ ]

## Implementación

## Validación

- [ ] Tests y chequeos relevantes en verde
```

- **Estado**: `Pendiente`, `En curso` o `Hecha`. Si depende de otra tarea, se indica debajo.
- **Pedido**: lo que se pidió, fiel: mismo alcance, sin agregar ni quitar. Si hay contexto que
  explica el porqué, va acá.
- **Criterios de aceptación**: afirmaciones verificables sobre el comportamiento o el resultado, no
  pasos. Se tildan a medida que se confirman.
- **Implementación**: qué cambió y en qué archivos, escrito después del trabajo. Incluye lo que el
  deploy necesita (migración, variable nueva) y qué se rompe sin eso.
- **Validación**: los comandos que realmente se corrieron y su resultado (`npm test`: 29 pasaron).
  "Pasaron los tests" solo no es una validación.

Si no se puede recuperar el pedido original (documentando un cambio viejo), decirlo en vez de
inventarlo.

## Los dos flujos

**"Creá una tarea con esto"**: crear el archivo en `Pendiente` y no implementar nada.

**"Creá una tarea con esto e implementala"**:

1. Crear la tarea con el pedido.
2. Leer el código y la spec del área antes de escribir nada.
3. Implementar el cambio en una rama `fgx-nnn-<descripcion>`.
4. Correr las suites (`rules/rules.md`, Tests y reporte).
5. Completar **Implementación** y **Validación** con lo que realmente pasó.
6. Pasar el **Estado** a `Hecha`.
7. Actualizar la spec de `docs/specs/` si cambió el comportamiento; crearla y sumarla al índice si
   ese dominio no tenía.

`/new-feature` es el mismo camino con un plan aprobado antes de tocar código.

El título del PR lleva el id: `Agregar CI con GitHub Actions (FGX-003)`.

## Specs

Divididas por dominio o flujo (reproducción y fuentes, subtítulos, Cast, cuentas y sesiones,
biblioteca sincronizada, catálogo y búsqueda, series, modo TV), nunca un archivo gigante ni uno por
archivo de código.

Escribir lo que es caro de redescubrir leyendo el código: reglas, flujos, estados, validaciones,
límites y el porqué de los números (timeouts, tamaños, intentos). Secciones típicas: Resumen, Flujo,
Reglas, Validaciones, Componentes, Huecos conocidos.

`docs/specs/README.md` es el índice: una tabla con cada spec y qué cubre, y una línea con lo que
todavía no está documentado.

No hacer:

- copiar el historial de tareas en una spec;
- documentar lo que el código ya dice claramente;
- repetir una regla en dos specs;
- describir comportamiento que no se pudo confirmar en el código. Decir que no está claro.
