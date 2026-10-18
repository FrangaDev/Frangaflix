---
name: git-commit
description: Escribir mensajes de commit para Frangaflix — leer el diff preparado y escribir un commit en español que diga qué cambió y por qué. Usar solo cuando se pide commitear o escribir un mensaje de commit.
---

# Commits

Commitear conforme a la autorización vigente de `AGENTS.md`; un cambio pedido ya autoriza su
commit verificable. Aplican las reglas de `.claude/rules/git.md` (español, sin firma de
IA de ningún tipo).

## Antes de escribir

- `git status` y `git diff --staged`: leer el cambio, no los nombres de archivo.
- En una rama, no en `main`.
- Nada de más: `.env`, `.wrangler/`, `dist/`, credenciales, URLs de fuentes, `console.log` sueltos.
- Dos cambios sin relación preparados juntos → ofrecer separarlos.

## Formato (el historial usa oraciones en infinitivo, sin prefijo)

```
<Resumen en infinitivo, con mayúscula, ~72 caracteres, sin punto final>

<Por qué hizo falta el cambio y qué hace, en líneas de hasta 72 caracteres.>

Refs: FGX-003
```

- El cuerpo explica el porqué; se omite solo si el resumen lo dice todo.
- `Refs:` con el id de la tarea cuando la hay.
- Sin `Co-Authored-By` ni ninguna otra mención a herramientas de IA.

Ejemplos del historial: `Corregir estados de conexión Cast y agregar diagnóstico sin datos
sensibles`, `Recuperar cargas Cast silenciosas y optimizar las listas largas de Miner`.
