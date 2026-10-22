# Progreso: apariencia experimental

FGX-044 a FGX-057 en `experimental/fgx-044-apariencia-catalogo`, a partir de main `ad38579`.

- Destacado manual, ranking, carruseles, tendencias y selector de siete plataformas.
- Tipografía anterior conservada por pedido expreso del usuario.
- Mi lista nativa, foco, teclado, movimiento reducido y catálogo alternativo.
- Sin migraciones ni cambios de reproducción. Integración en main por avance fast-forward
  tras la revisión FGX-057; experimento horizontal en una rama posterior independiente.
- Chromium: aplicación completa con datos reales interceptados a 320/375/1280 px, sin desbordes.
- Falta probar en el preview el acceso a los metadatos de otras plataformas y los recursos
  visuales externos: la red del entorno los bloquea. La portada pública de Movy sí respondió.
- `npm run check`: 308 pruebas en 65 archivos, formato, lint, build y validate correctos.

- FGX-045 usa el orden y las colecciones públicas de Movy, incluidas próximas series y recién
  añadidos. Las recomendaciones personalizadas de cuentas de Movy no se importan.

- FGX-046 agrega respaldo de metadatos desde el navegador, caché opcional y diagnóstico
  copiable ante el fallo general reportado. Pruebas con red interceptada y runtime local de
  Cloudflare; sigue pendiente verificar el acceso real al proveedor desde el preview del usuario.

- FGX-047 agrega swipe táctil del destacado y corrige alineación izquierda del encabezado
  del catálogo en celular; conserva scroll vertical, controles y tipografías.

- FGX-048 retira la sombra roja de los botones activos del header; selección con fondo neutro.

- FGX-049 implementa «Para ti» antes del Top 10 con señales locales de vistos, progreso y
  Mi lista; excluye títulos guardados/reproducidos/vistos y próximas series. Usa géneros ya
  conocidos, hasta 60 señales y 20 resultados; sin red ni persistencia de personalización.
  Reutiliza el sistema visual, filtros y acciones y conserva el foco al guardar sugerencias.
  Revisión independiente: Ship y 23 pruebas dirigidas en tres archivos. Chromium a 1280/375 px
  verificó actividad, vacíos, guardado/foco y vaciado del perfil con red interceptada; fuentes
  e imágenes remotas siguen sin verificarse por el bloqueo del entorno. Tarea completada; la
  disposición Ship corresponde a esta extensión.

- FGX-050 corrige los cuatro hallazgos del PR review: descubrimiento independiente del catálogo
  habitual, errores de plataforma obsoletos, foco perdido por respuestas de otra plataforma y
  Para ti desactualizado. Siete regresiones verifican ambos órdenes de carga, filtros y scroll.
  Chromium a 375/1280 px con red interceptada comprueba la actualización por sección y conserva
  el nodo de Netflix al terminar Disney. Sin cambios visuales ni integración en main.

- FGX-051 amplía el destacado a todo el ancho y agrega transiciones direccionales, flechas y
  autoplay cada siete segundos con pausa manual. Conserva foco, swipe y tipografías; se detiene
  fuera de pantalla, por foco/hover y movimiento reducido. Nueve pruebas nuevas y Chromium
  320–2560 px verifican controles, limpieza de capas y ausencia de desbordes. Imágenes/fuentes
  externas siguen pendientes de verificación en preview. Sin integración en main.

- FGX-052 presenta las recomendaciones de Inicio en 16:9 con backdrop, conservando ranking y
  acciones. Seguir viendo y grillas siguen verticales; el póster de respaldo no se deforma.
  Tres regresiones y Chromium 320/375/800/1920 px verifican proporciones, marcadores y guardados.
  Imágenes sustituidas por fondo de prueba en la comprobación local; descarga real pendiente
  de preview. Sin integración en main.

- FGX-053 elimina el límite de ancho de Inicio y calcula las tarjetas por el ancho de cada fila:
  3–7 columnas en escritorio, una tarjeta y parte de otra en celular. Chromium 320–2560 px
  verificó medidas, marcadores, proporciones y guardados. Seguir viendo conserva sus tarjetas;
  otras vistas mantienen su contenedor. Sin cambios de lógica ni integración en main.

- FGX-054 restaura los pósters verticales originales a pedido del usuario, conservando Inicio
  a todo el ancho y tarjetas fluidas: 4–10 columnas en escritorio, dos y parte de otra en celular.
  Se retira la variante panorámica y se actualizan sus tres regresiones al comportamiento vigente.
  Chromium 320–2560 px verifica proporciones, cálculos por fila, marcadores y guardados; sin
  cambios al destacado animado ni integración en main.

- FGX-055 reduce ligeramente las portadas (aproximadamente 10–12 %) mediante mayor densidad
  de columnas, sin perder formato vertical ni ancho adaptable. Modo TV, Seguir viendo y destacado
  conservan sus tamaños. Comprobación en Chromium 320–2560 px y suite completa sin cambios de lógica.

- FGX-056 reemplaza los botones grandes de plataformas por logos locales compactos junto al
  título, con selección blanca, nombres accesibles y recuperación a texto. En celular el
  selector se desliza. Chromium 320/375/800/1920 px verificó los siete PNG reales, teclado,
  foco y portadas verticales sin cambios; dos regresiones nuevas. Sin integración en main.

- FGX-057 cierra la revisión previa a main sin hallazgos pendientes tras corregir dos P2:
  cierre de cuerpos rechazados y foco del destacado al recibir discovery. Ocho regresiones
  verificadas en rojo/verde; revisión independiente y Chromium 375/1920 px. La API de PRs
  devuelve Forbidden; el procedimiento autorizado es promoción fast-forward verificada.
  La rama posterior `experimental/fgx-058-portadas-horizontales` parte del mismo main validado,
  sin activar todavía otro formato de tarjetas.
