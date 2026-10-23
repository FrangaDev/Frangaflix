# Progreso: Movy nativo

Sólo `experimental/fgx-072-movy-nativo`, PR #64 contra la rama experimental anterior.
No integrar ni publicar main sin un nuevo pedido explícito del usuario.

- Chromium confirmó el flujo actual de seed y Miami. REA no produjo un análisis útil
  dentro del plazo; se documenta esa limitación.
- Browser Run permite recuperar el paquete real y el backend entrega fuentes firmadas
  a nuestro Player. Sólo películas/Miami en esta primera prueba.
- Configuración y secreto sólo en previews; secreto con alcance Browser Run y siete
  días de vigencia. Producción no habilita esta vía.
- 344 pruebas/71 archivos, formato, lint, build y validate correctos en 40030016729.
- Player real con paquete recién obtenido, proxy firmado y CDN reales: 3840 × 2080,
  73 cuadros y 3,003 segundos. Sesión sintética local; no es login de producción.
- Pendiente confirmar la preview final y la reproducción del usuario. Cuota gratuita
  de navegador limitada; no se habilitó ningún plan pago.
