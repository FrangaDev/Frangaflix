# Recuperación de películas Movy con navegador remoto

Sólo experimental. Entrada: id de película validado; salida: fuentes de Miami para
el reproductor nativo. No modifica cuentas, D1 ni solicitudes por segmento.

- MB-P01: conserva calidades y no devuelve la clave temporal.
- MB-N01: rechaza identidad distinta, clave inválida y paquete ausente.
- MB-P02: endpoint fijo, origen y parámetros cerrados, pase firmado de sesión.
- MB-N02: cuota del navegador agotada sin reintentar.
- MB-N03: configuración ausente o id inválido sin solicitudes externas.
- MB-S01: cancelación previa sin solicitudes externas.

Implementados en `tests/server/movy-browser.test.js`; ejecución completa correcta en 40030016729 (344 pruebas).
La reproducción real requiere además una pasada con Chromium y CDN del proveedor.
