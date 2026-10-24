# Progreso: Movy con navegador primero

Sólo experimental/fgx-076-movy-navegador-primero, desde main 36e4e30.
No integrar ni publicar main sin un nuevo pedido explícito.

- Nuevo modo secuencial: navegador local primero, Pages sólo tras fallo/vacío/timeout.
- Firma HLS y reproductor existentes; sin cambios en Cloudflare, D1 ni dependencias.
- Laboratorio exporta vía de fuentes e indicador de respaldo para comparar órdenes.
- Pendientes CI y preview. Conectividad real del usuario aún sin verificar.
