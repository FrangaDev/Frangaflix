# Progreso: conexión de Movy

Rama exclusiva `experimental/fgx-071-movy-conexion`, PR #63 en borrador.
No integrar ni publicar main sin un nuevo pedido explícito del usuario.

- El reporte Pages da 429; fallback da MOVY_SEED_FAILED sin HTTP observable.
- Prueba remota con Origin Frangaflix: 403 sin permiso CORS. No puede concluirse
  el motivo exacto del fallo de red local sólo a partir de HTTP 0.
- La película de Movy indicada por el usuario responde 200 con X-Frame-Options DENY.
  No se agregó iframe ni se alteró el transporte para eludir restricciones del proveedor.
- No se cambió el reproductor. El éxito FFmpeg desde GitHub no acredita acceso desde
  Cloudflare ni desde el navegador del usuario.
- Sigue pendiente conseguir una integración nativa que el proveedor permita y que
  funcione desde Frangaflix; no se da el problema por resuelto.
- Evidencias y límites en docs/tasks/FGX-071.md.
