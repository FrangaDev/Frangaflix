# Cambios

## 1.3.0 · 2026-10-14

- Inicio, ficha y reproducción pasan a pantallas separadas sin reescribir el reproductor en React.
- Rutas navegables: `/title/movie/{id}`, `/title/tv/{id}`, `/watch/{id}` y `/watch/{id}/{temporada}/{episodio}`.
- Recarga directa y navegación Atrás/Adelante compatibles con ChatGPT Sites y Netlify.
- Nueva estética compacta en negro y blanco, tipografía condensada, fichas editoriales y lista de episodios de una columna.
- La versión `v1.2.0` continúa como respaldo estable anterior a estos cambios visuales.

## 1.2.0 · 2026-10-13

- Primera versión estable con reproducción confirmada por Fran antes de continuar con mejoras estéticas.
- Replicación del flujo actual de FrameX para Miner/Movy y Valkyrie/Videasy, con fuentes HLS verificadas en inglés hasta 2160p.
- Resolvedor especial para CineJoy y conservación del resto del catálogo mediante la API general.
- Miner y Valkyrie pasan al comienzo de Automático; Bowler queda exclusivamente para selección manual.
- Se elimina el comprobador estricto de audio que descartaba fuentes válidas.
- Compatibilidad de las rutas de proveedor de ChatGPT Sites con las funciones de Netlify.

## 1.1.1 · 2026-10-13

- Mantener reproductor propio como principal porque la red del usuario bloquea FrameXTV. Catálogo, búsqueda y fuentes mediante funciones Netlify; adaptación de URL del proxy del proveedor.
- Volver al automático sin comprobador previo de video ni bloqueo por audio, por pedido de Fran.
- Probar todas las fuentes devueltas y cambiar cuando la reproducción real falla.
- Mantener inglés como preferencia cuando está identificado, sin impedir otros idiomas.
- Conservar proveedores conocidos como Headhunter aunque el catálogo actualizado los omita.
- Pruebas simuladas con la ficha local de Toy Story 5. Disponibilidad externa pendiente de verificar en el sitio publicado.

## 1.1.0 · 2026-10-13

- Automático consulta el catálogo de proveedores disponible; respaldo de siete proveedores cuando el catálogo no responde.
- Inglés como audio preferido y migración de la preferencia anterior, manteniendo elección explícita para otros idiomas.
- Comprobación de fuentes sin descartar cabeceras vacías; prueba otras variantes HLS si la primera falla.
- Resultados por proveedor visibles y nombres de proveedor en las fuentes.
- Pruebas de regresión para descubrimiento, fallos HLS y preferencia inglesa.

## 1.0.0 · 2026-10-13

- Primera versión completa de Frangaflix en el repositorio privado.
- Interfaz oscura, catálogo, favoritos, historial y respaldo.
- Reproductor propio y selección de fuentes con prioridad de audio español.
- Subtítulos automáticos, apariencia y corrección de sincronización.
- Temporadas y episodios con recuentos y miniaturas.
- Adaptación a Netlify Functions y configuración de publicación.
