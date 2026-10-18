---
description: Auditoría de solo lectura de bugs, seguridad, rendimiento y diseño. Nunca cambia código.
argument-hint: [vacío = todo el repo | changes | branch <base> | ruta | performance | architecture]
---

# /audit

Auditar el alcance de `$ARGUMENTS` y reportar. **Solo lectura**: no modificar nada; los arreglos van
por `/apply-fix`. Git solo `status`, `diff`, `log`, `show`.

| `$ARGUMENTS`                   | Alcance                          |
| ------------------------------ | -------------------------------- |
| _(vacío)_                      | Todo el repositorio              |
| `changes`                      | Diff de trabajo                  |
| `branch <base>`                | Rama contra `<base>`             |
| ruta(s)                        | Esos archivos o carpetas         |
| `performance` / `architecture` | Todo el repo, solo esa categoría |

Para `changes` y `branch`, usar el método de la skill `find-bugs` (diff completo, superficie de
ataque, checklist, verificación, revisión previa a concluir) pero reportar con el formato de abajo.

## Qué es "correcto"

`@rules/rules.md` (violación = hallazgo), `@practices/practices.md` (desvío = Bajo como mucho), las
skills `frontend-web` y `backend-cloudflare` (forma esperada) y `context/` (intención).

## Buscar

Bugs funcionales · proxies que aceptan destinos fuera de la lista blanca · rutas sin auth ·
validación faltante · XSS por `innerHTML` sin escapar · `catch` vacíos y errores silenciosos ·
carreras entre requests y cancelaciones · fugas de listeners y timers · consumo de requests y D1
del plan gratuito · diferencias entre lo que el cliente espera y lo que la API devuelve · código
muerto y duplicación.

**Fuera de alcance: tests** (los cubre `/review-pr`).

## Antes de reportar

Leer el código real y quién lo llama, verificar si ya hay una validación que lo protege, decir el
impacto real, citar líneas y recomendar un arreglo sin aplicarlo. Nada de especulación.

## Formato

```markdown
# Reporte de auditoría

## Alcance

## Resumen (estado general + cantidad por severidad)

## Hallazgos

### [Severidad] Título

- Confianza: Alta | Media | Baja
- Categoría · Archivo · Línea(s)
- Descripción · Evidencia · Impacto
- Arreglo recomendado (no aplicado) · Cómo verificarlo a mano

## Plan de acción (en orden)

| Severidad | Hallazgo | Archivo | Confianza |
```

Severidad: Crítica, Alta, Media, Baja, Informativa. Ocultar cualquier secreto que aparezca.
