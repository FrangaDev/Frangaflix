# Cambios

## En desarrollo · 2026-10-15

- Panel privado en Mi cuenta para `fran`: crear, listar, habilitar, deshabilitar y cambiar contraseñas sin consola ni migraciones nuevas.
- Autorización administrativa comprobada en el servidor, revocación de sesiones al cambiar claves y bloqueo de deshabilitación propia.

- Cuentas privadas por nombre de usuario y contraseña, sin registro público; alta, bloqueo y cambio de contraseña mediante herramienta del administrador.
- D1 para listas, vistos y progreso por usuario; importación local explícita, cola sin conexión, versiones y marcas de eliminación.
- Configuración de cuentas desactivada hasta completar migraciones y primera alta.

- Buscar desde una ficha o reproducción vuelve al catálogo para mostrar resultados y errores; una carga de ficha anterior ya no puede ocultarlos.

- Menú compacto inspirado en el boceto: altura automática, lista de calidades con selección marcada, interruptor de siguiente episodio y sección conservada al cerrar y reabrir.
- Ocultar contenedores vacíos de controles reubicados y mostrar «Resolución no informada» en lugar de 0 kbps.

- Ajustes de calidad reorganizados: resolución primero, perfil de conexión después, resumen actualizado y cierre con Escape. En celular el panel queda debajo del video; en escritorio, sobre la barra de controles.

- El selector de calidad respeta la elección manual durante el buffering, elimina límites automáticos en modo manual y restaura por dimensiones al cambiar de fuente.
- Las fuentes de calidad fija y HLS nativo muestran su limitación; Automática recupera los límites del perfil Estable.

- Detectar congelamientos durante la reproducción aunque no haya eventos de error; reconectar antes de cambiar de fuente conservando el minuto.
- Cambiar de fuente ante enlaces rechazados (HTTP 401/403/404/410) o listas HLS inválidas, sin comprobaciones previas.
- Evitar que eventos de una fuente anterior alteren la nueva reproducción; respetar pausa, búsqueda y pestañas en segundo plano.

- Respuesta vacía o malformada del resolvedor especial: probar la API alternativa.
- Reintento único ante HTTP 502/503/504, con tiempo total limitado.
- Evitar consultas repetidas a proveedores agotados durante la misma reproducción y URLs duplicadas.
- Adaptadores Cloudflare Pages para video y Subtitle Cat, configuración del runtime y cabeceras.
- Pruebas de regresión de fallback, cancelación y rutas Cloudflare; disponibilidad externa pendiente de comprobar.

## 1.3.0 · 2026-10-14

- Inicio, ficha y reproducción pasan a pantallas independientes sin reescribir el reproductor en React.
- Rutas navegables para películas, series y episodios: `/title/movie/{id}`, `/title/tv/{id}`, `/watch/{id}` y `/watch/{id}/{temporada}/{episodio}`.
- Recarga directa y navegación Atrás/Adelante compatibles con ChatGPT Sites y Netlify.
- Nueva estética cinematográfica en negro, blanco y rojo, tipografía condensada y fichas editoriales inspiradas en FrameX.
- Reproductor reorganizado y adaptable, sin bordes blancos en pantalla completa y con controles que se ocultan correctamente.
- Menú de ajustes compacto y separado por categorías: fuente/calidad, velocidad, subtítulos y estilo de subtítulos.
- Subtítulos contenidos dentro del video, con fuente, tamaño, color, fondo, opacidad, sombra, retraso y corrección progresiva configurables.
- Posición vertical de subtítulos mediante presets y control deslizante, con vista previa y persistencia local.
- Aviso para continuar desde el minuto guardado, reiniciar desde cero o cerrar la sugerencia.
- Temporadas y episodios reales con recuentos, miniaturas, navegación siguiente/anterior y URL directa.
- Mejoras en Seguir viendo, incluida una acción compacta para quitar títulos sin tapar la carátula.
- Miner/Movy y Valkyrie/Videasy continúan priorizados por calidad e inglés; Bowler permanece únicamente como opción manual.
- Sitio publicado en `https://frangaflix.frangalla.chatgpt.site` y preparado para Netlify.
- La versión `v1.2.0` continúa disponible como respaldo estable anterior a esta renovación.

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
