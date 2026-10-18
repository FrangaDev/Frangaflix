# Cómo mantener `context/`, `plans/` y `progress/`

- Al terminar una tarea o una sesión, actualizar el `progress/*.md` de la iniciativa.
- `progress/` refleja el **estado actual**, no un historial: se reescribe en lugar de agregar
  entradas abajo. Si no existe el archivo de la iniciativa, se crea.
- Cuando algo deja de ser "lo último que se hizo" y pasa a ser parte estable de la arquitectura,
  se mueve a `context/`.
- `plans/` es lo que falta; `progress/` es lo que está hecho. Cuando un plan se completa, lo vigente
  pasa a `context/` y el plan se achica o se borra.
- `context/architecture.md` describe el código actual: se actualiza en el mismo PR que lo cambia.
- El registro formal es `docs/tasks/` y `docs/specs/` (`practices/spec-driven-development.md`): un
  cambio terminado deja su tarea en `Hecha` y su spec actualizada, diga lo que diga `progress/`.
