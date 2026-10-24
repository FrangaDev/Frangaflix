# Progreso: Movy nativo

El usuario autorizó explícitamente integrar en main la versión de ab988eda mediante
el PR #64. La rama experimental se conserva. Los cambios y pruebas futuros siguen
siempre en experimental y requieren un nuevo pedido para integrarse.

- Películas/Miami mediante Browser Run y transporte firmado del Player propio.
- Renovación de seed, caché interna de 60 s separada del CDN público y firmas por sesión.
- Consultas compartidas dentro del cliente con cancelación independiente.
- Usuario confirmó reproducción desde la ficha en c5c4293c. Worker aislado recuperó
  cuatro fuentes para 969681 y la consulta inmediata reutilizó fuentes en caché.
- FGX-075 configura producción con credencial independiente de mínimo privilegio,
  sin el vencimiento de siete días de la prueba de preview.
- CI 40045456976: formato, lint, servidor, cliente, build y validate correctos.
  Se corrigió el falso fallo del test que confundía 999 con tiempos como 2.999.
- Continúa el plan gratuito, con cuota global limitada. Sin cambios en D1 ni solicitudes
  por segmento. No se afirma reproducción completa de todas las ciudades ni series.
