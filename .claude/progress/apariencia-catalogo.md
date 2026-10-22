# Progreso: apariencia experimental

FGX-044 a FGX-048 en `experimental/fgx-044-apariencia-catalogo`, a partir de main `ad38579`.

- Destacado manual, ranking, carruseles, tendencias y selector de siete plataformas.
- Tipografía anterior conservada por pedido expreso del usuario.
- Mi lista nativa, foco, teclado, movimiento reducido y catálogo alternativo.
- Sin migraciones ni cambios de reproducción; no se integra en main en esta tarea.
- Chromium: aplicación completa con datos reales interceptados a 320/375/1280 px, sin desbordes.
- Falta probar en el preview el acceso a los metadatos de otras plataformas y los recursos
  visuales externos: la red del entorno los bloquea. La portada pública de Movy sí respondió.
- `npm run check`: 270 pruebas en 58 archivos, formato, lint, build y validate correctos.

- FGX-045 usa el orden y las colecciones públicas de Movy, incluidas próximas series y recién
  añadidos. Las recomendaciones personalizadas de cuentas de Movy no se importan.

- FGX-046 agrega respaldo de metadatos desde el navegador, caché opcional y diagnóstico
  copiable ante el fallo general reportado. Pruebas con red interceptada y runtime local de
  Cloudflare; sigue pendiente verificar el acceso real al proveedor desde el preview del usuario.

- FGX-047 agrega swipe táctil del destacado y corrige alineación izquierda del encabezado
  del catálogo en celular; conserva scroll vertical, controles y tipografías.

- FGX-048 retira la sombra roja de los botones activos del header; selección con fondo neutro.
