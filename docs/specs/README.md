# Specs

Cómo funciona Frangaflix **hoy**: flujos, reglas, rutas de API, validaciones y persistencia.
El historial de cambios está en `../tasks/` (`FGX-nnn`). Cada spec termina con **Huecos conocidos**:
comportamiento actual que probablemente esté mal, hasta que una tarea lo corrija.

Ver `.claude/practices/spec-driven-development.md`.

## Specs

| Spec | Cubre |
|---|---|
| _Ninguna todavía_ | Se generan con `/init-context` |

## Documentación existente que funciona como spec

Hasta migrarla a esta carpeta, esta documentación describe el comportamiento vigente:

| Documento | Cubre |
|---|---|
| [cloudflare-accounts.md](../cloudflare-accounts.md) | Cuentas, sesiones, administración de usuarios y D1 |
| [cloudflare-cast.md](../cloudflare-cast.md) | Cast: pases firmados, proxy de medios y subtítulos |
| [provider-recovery.md](../provider-recovery.md) | Recuperación de fuentes cuando falla un proveedor |
| [subtitle-selection.md](../subtitle-selection.md) | Búsqueda y elección de subtítulos |
| [sagas.md](../sagas.md) | Agrupación de películas en sagas |

## Sin documentar

Reproducción y orden de fuentes, catálogo y búsqueda, series y temporadas, biblioteca sincronizada,
modo TV.
