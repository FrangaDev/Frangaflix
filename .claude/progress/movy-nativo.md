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
- Preview confirmada por Cloudflare en PR #64: https://c46c8030.frangaflix.pages.dev/,
  commit 0753c9d, CI 40034374602 correcta. Main sigue en 1ab9161.
- El usuario informó que c46c8030 no encuentra fuentes. FGX-073 conserva el error de
  Pages que el respaldo ocultaba y reemplaza la pausa fija por una marca de respuesta.
- Worker aislado con credencial equivalente obtuvo cuatro fuentes reales; una ejecución
  anterior no recuperó el paquete. El adaptador corregido también recuperó cuatro fuentes
  reales en Cloudflare. La suite pasa: 347 pruebas, formato, lint, build y validate.
- Preview c5c4293c, commit 3a42bb1: el usuario confirmó reproducción desde la ficha.
- FGX-074 corrige renovación de seed, caché interna breve sin firmas, agrupación de
  consultas del cliente e importación reproducible de Playwright. CI 40043959468:
  formato, lint, servidor, cliente, build y validate correctos.
- Preview FGX-074 desplegada: https://ab988eda.frangaflix.pages.dev/, commit 5405bd8.
  Worker aislado recuperó cuatro fuentes para 969681 y reutilizó la caché en la consulta
  inmediata. Namespace final separado del CDN público y cubierto por regresiones.
- Cuota gratuita limitada y credencial temporal; no se habilitó ningún plan pago.
