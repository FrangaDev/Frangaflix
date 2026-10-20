# Progreso: reproducción

FGX-021: corrección de arranque para fuentes protegidas y reanudación HLS.

- Fallo aportado por el usuario: Miner Miami 4K/2160p, capa directa, sin video ni buffer.
- Fuente comprobada con servicios reales: 3840×2080 H.264/AAC; decodificación en memoria del
  inicio y del minuto 29:57 correcta. No acredita reproducción en su navegador.
- Fuentes envueltas con pase propio usan Pages primero; conservan todas las capas de respaldo,
  hosts directos, skipProxy y la preferencia aprendida por reproducción real.
- HLS recibe el minuto guardado desde su construcción; no debe descargar el inicio antes de
  buscarlo. El diagnóstico muestra conexión actual y último fallo con recurso/HTTP controlados.
- Sin nuevas dependencias, solicitudes por segmento, cambios D1 ni extensión de plazos.

Validación Node 22: check completo correcto, 181 pruebas/43 archivos y siete mutaciones
detectadas/restauradas. Publicación pendiente. La reproducción 2160p en la red del usuario sigue pendiente
hasta su confirmación; no se considera resuelta por la suite o por ffmpeg.
