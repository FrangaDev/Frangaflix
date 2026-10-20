# Specs

Cómo funciona Frangaflix **hoy**: flujos, reglas, rutas de API, validaciones y persistencia.
El historial de cambios está en `../tasks/` (`FGX-nnn`). Cada spec termina con **Huecos conocidos**:
comportamiento actual que probablemente esté mal, hasta que una tarea lo corrija.

Ver `.claude/practices/spec-driven-development.md`.

## Specs

| Spec                                                     | Cubre                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------------- |
| [api-y-autenticacion.md](api-y-autenticacion.md)         | Contrato de rutas, métodos, cookie y pases Cast                        |
| [fuentes.md](fuentes.md)                                 | Orden general y excepción de idiomas de Bowler                         |
| [reproduccion.md](reproduccion.md)                       | Consulta, carga y recuperación de fuentes del reproductor              |
| [despliegue-y-validacion.md](despliegue-y-validacion.md) | Check local, bloqueo de Pages y configuración externa de CI            |
| [laboratorio-fuentes.md](laboratorio-fuentes.md)         | Prueba experimental de fuentes, conexiones y evidencia de reproducción |

## Documentación existente que funciona como spec

Hasta migrarla a esta carpeta, esta documentación describe el comportamiento vigente:

| Documento                                           | Cubre                                              |
| --------------------------------------------------- | -------------------------------------------------- |
| [cloudflare-accounts.md](../cloudflare-accounts.md) | Cuentas, sesiones, administración de usuarios y D1 |
| [cloudflare-cast.md](../cloudflare-cast.md)         | Cast: pases firmados, proxy de medios y subtítulos |
| [provider-recovery.md](../provider-recovery.md)     | Recuperación de fuentes cuando falla un proveedor  |
| [subtitle-selection.md](../subtitle-selection.md)   | Búsqueda y elección de subtítulos                  |
| [sagas.md](../sagas.md)                             | Agrupación de películas en sagas                   |

## Sin documentar

Catálogo y búsqueda, series y temporadas, biblioteca sincronizada y modo TV.

- [Descargas sin conexión](descargas.md): MP4/HLS, guardado local, límites y subtítulos separados.
