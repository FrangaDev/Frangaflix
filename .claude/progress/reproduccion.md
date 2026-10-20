# Progreso: reproducción

FGX-022: conservar la conexión firmada cuando la consulta desde Pages falla y el navegador
extrae las fuentes de respaldo.

- El usuario confirma que FGX-021 aún no reproduce UHD: llega a FrameXTV tras fallar directa.
- Prueba desde Workers: /seed devuelve 429, pero CDN entrega lista/init por acceso directo.
  El código confirma que el respaldo del navegador perdía signedUrl; ahora se firma por lotes.
- Lista cerrada de tres CDNs conocidos, HLS HTTPS/443, encabezados fijos, sesión real, origen
  obligatorio, 32 URLs/64 KiB y cancelación. Un host no admitido conserva sus capas anteriores.
- Prueba con handlers reales desde Worker: attach 200; lista firmada 200 en 1,136 s; init
  206/1.212 bytes en 270 ms y segmento 206/65.536 bytes en 174 ms (lectura parcial en memoria).
- Worker, consumidor y cola temporales eliminados; ningún cron activado. Sin cambios D1 ni
  nuevas solicitudes por segmento. Una petición autenticada adicional por lote de respaldo.

Suite Node 22: 191 pruebas/45 archivos, build, lint, formato y validate correctos. Trece mutaciones
detectadas/restauradas y una regresión concurrente que falló antes del arreglo. Publicación y confirmación de reproducción del usuario en curso. La prueba remota del servidor
no sustituye la reproducción en su navegador.

La firma de listas largas comparte HMAC pendiente: 1.105 referencias del mismo ámbito
generan una firma en vez de 1.105, conservando separación por origen y encabezados.
