# Progreso del laboratorio de fuentes

La rama `experimental/nuve-fuentes` permite probar Nuve+ y Addon Latam con los complementos
de la cuenta administradora. La preview usa la base de usuarios habitual. Producción tiene su propia tabla y clave
para complementos. Las pruebas locales
de FGX-081 confirmaron HLS y MP4 con medios simulados. Queda por comprobar la reproducción
con los enlaces personales de ambos proveedores.

FGX-082 retira las 17 fuentes aprobadas del catálogo que comparten el laboratorio y el
reproductor. El comportamiento vigente está en `docs/specs/laboratorio-fuentes.md` y
`docs/specs/fuentes.md`.
