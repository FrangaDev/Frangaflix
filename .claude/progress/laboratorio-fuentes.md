# Progreso: laboratorio experimental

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

Pendiente: publicación de rama, validación del despliegue y prueba del navegador.
