# Progreso: laboratorio de fuentes y acceso a previews

FGX-036: el usuario pidió entrar a las vistas previas con sus cuentas habituales.
`env.preview` apunta ahora a `frangaflix-users` y conserva los administradores de
producción. Los próximos despliegues comparten biblioteca, progreso y ajustes;
los anteriores mantienen su binding histórico. La base de laboratorio se conserva.
El detalle vigente está en `docs/specs/laboratorio-fuentes.md` y
`docs/cloudflare-accounts.md`.

## Referencia histórica de FGX-023

FGX-023 en `experimental/continuacion-video`, basada en `7b22a6b` (FGX-022).
Pedido explícito: no integrar en main ni activar auto-merge.

La página `/laboratorio/` reutiliza resolución, normalización y firma actuales. Permite
elegir fuente y conexión, observar reproducción y copiar un informe sin URLs.
No monta el reproductor habitual ni sincroniza progreso.

Prueba real: Miner devolvió 8 fuentes/2 subtítulos y Valkyrie 5/0. Una lista HLS por
proveedor respondió 200. No se descargaron segmentos ni se validó reproducción.
El bundle actual de framextv.cc no pudo consultarse por bloqueo de red.

Node 22: check completo correcto, 199 pruebas en 46 archivos, build y validate.
Cloudflare: base `frangaflix-laboratorio` creada, migraciones 0001–0003 aplicadas y cuenta
de prueba preparada. Preview separada de la base de producción y habilitada sólo para esta rama.

Rama publicada con commit funcional `cf95dcc`. Build y despliegue confirmados por Cloudflare:
https://28b1bceb.frangaflix.pages.dev/laboratorio/ (preview con D1 de prueba).
Main remoto permanece en `7b22a6b`; no hubo merge ni auto-merge.

Pendiente: prueba de login, layout y reproducción desde el navegador del usuario.
El proxy del entorno bloquea también el dominio de la preview, por lo que la API de
Cloudflare acredita el despliegue pero no se hizo una prueba HTTP de la página.
