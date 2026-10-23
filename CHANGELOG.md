# Cambios

## 1.7.0 · 2026-10-23

- Movy nativo después de Miner, selección de servidores y calidad fija/automática, mejor arranque
  HLS, búfer UHD acotado y diagnóstico de conexiones.
- Inicio con selecciones públicas de Movy, tendencias, plataformas con logos y recomendaciones
  Para ti según vistos y Mi lista. Pósters verticales compactos y adaptables.
- Destacado de ancho completo con carrusel automático, gestos y pausa; altura ajustada en escritorio.
- Header flotante con búsqueda animada y barra inferior en celular. Navegar a una sección vuelve arriba.
- Fichas con panorama/degradado, póster conservado y carga paralela de información de series.
- Explorador de episodios con scroll propio, lista/tarjetas horizontales, orden y búsqueda global.
- Mi lista con filtro de tipo, avisos agrupados y descartables, y marcadores rojos en las portadas.
- Anime con carga independiente, IDs nativos y reintento. Previews nuevas con cuentas habituales.
- Validación local: 330 pruebas, formato, lint, build y validate. La disponibilidad de proveedores
  y el acceso real/CORS de Anime siguen sujetos a verificación desde el despliegue.

Notas completas: [v1.7.0](docs/releases/v1.7.0.md).

## 1.6.0 · 2026-10-20

Esta versión reúne los cambios posteriores a v1.5.0 y deja una etiqueta verificable del código
integrado en `main`.

### Reproductor y fuentes

- Recuperación de video desde Cloudflare Pages y respaldo firmado del navegador, sin exponer el
  navegador a dominios bloqueados de FrameXTV. Inicio y reanudación HLS desde el minuto guardado.
- Consulta concurrente de proveedores, alternativas que llegan durante la reproducción y mejores
  criterios para ordenar calidad, idioma y conexiones. Diagnóstico del último fallo y opción de
  usar el reproductor original de FrameXTV cuando la red lo permite.
- Prueba de fuentes bajo el reproductor para todas las cuentas: panel plegable con proveedor,
  consulta, fuente y conexión, usando el título y episodio abiertos.
- Laboratorio independiente en `/laboratorio/` para administradores, con prueba de transporte,
  eventos de reproducción y reporte sin enlaces temporales. La preview usa una D1 separada.
- Descarga local de HLS sin cifrar y subtítulos activos en archivo separado, además de la descarga
  MP4 existente. La disponibilidad sigue dependiendo de los proveedores.

### Series y subtítulos

- Al terminar un capítulo, **Seguir viendo** ofrece el siguiente episodio confirmado para empezar
  desde cero; la cuenta sincroniza ese estado entre dispositivos.
- Los diálogos largos de subtítulos continúan en varias líneas y los ubicados abajo crecen hacia
  arriba para evitar cortes.

### Plataforma

- Migración a módulos y Vite, con build de dos páginas, pruebas de cliente y servidor, formato,
  lint y validación antes del despliegue de Cloudflare Pages. Se retiraron los adaptadores Netlify.
- Panel de cuenta y administración, control global del respaldo FrameXTV y sincronización de las
  preferencias y el progreso correspondientes.

### Límites conocidos

- Una fuente listada o un manifiesto recibido no garantiza que el video se reproduzca. La
  disponibilidad, el audio y los subtítulos pueden variar por proveedor y episodio.
- El laboratorio y las comprobaciones automatizadas no sustituyen una prueba de reproducción en
  cada dispositivo o red. El embed original requiere acceso directo a FrameXTV.

## 1.5.0 · 2026-10-16

Esta versión reúne los cambios posteriores a v1.4.0 y conserva la compatibilidad con Cloudflare Pages y Netlify.

## Reproductor y continuidad

- Selector rápido de servidores sobre el video, con estados de conexión y tarjeta de carga animada. El selector se oculta junto con los controles.
- Seguir viendo restaura el minuto, episodio, proveedor y configuración guardada de subtítulos. La portada reanuda la reproducción y el nombre abre la ficha, manteniendo la tipografía del catálogo.
- El botón de reproducción de la ficha indica dónde continuar y muestra el tiempo guardado y restante.
- Vista previa del siguiente episodio con cuenta regresiva cancelable para reproducción automática.
- Eliminación del candado y ajustes del HUD: los botones de volumen del sistema no lo muestran y los contornos de foco se reservan para navegación con teclado.
- Desfase de subtítulos al principio de sus ajustes.
- Descarga desde Ajustes para fuentes MP4, con selección de calidad y nombre de película o episodio. Los subtítulos externos no se incluyen; HLS no se descarga.
- Relación de aspecto guardada en este navegador: original, 16:9, 4:3, 21:9 y 1:1, con adaptación al tamaño disponible.

## Fuentes, subtítulos y Cast

- Extracción alternativa para Headhunter, Hog Rider y Lava Hound cuando falla la API, con límites de tiempo y destinos de consulta restringidos.
- Ruta de extracción desde el navegador para Headhunter, comprobada para obtener fuentes de Ben 10 T1 E1.
- Bowler muestra únicamente fuentes identificadas como inglés o español, con prioridad del inglés y aviso cuando no encuentra ninguna compatible.
- Correcciones de consultas de identificación de OpenSubtitles y de selección pendiente de subtítulos: una búsqueda tardía no cancela la descarga elegida de Subtitle Cat.
- Recuperación de cargas vacías o rechazadas en Cast, conservando sesión y posición, mejoras del transporte fMP4 y panel de estado del receptor.

## Catálogo, fichas y navegación

- Búsqueda con sugerencias, consultas recientes y tolerancia a errores de escritura.
- Sección de episodios nuevos sin ver de las series guardadas.
- Reparto y personajes en las fichas, con sugerencias enriquecidas.
- Secciones de sagas y universos compartidos para los títulos incluidos en el catálogo curado.
- Corrección de temporadas de anime agrupadas por años: se utiliza la numeración de episodios del proveedor y se adaptan enlaces antiguos cuando existe una correspondencia verificada.
- Modo TV con controles más grandes y navegación mediante mando.
- Navegación superior compacta, nueva pestaña Anime y mejoras de espaciado en Seguir viendo; puntuación separada de la cruz de quitar.

## Validación y límites conocidos

- Pruebas automatizadas completas, compilación para Pages y validación de recursos y rutas. Las funciones nuevas del reproductor también tienen pruebas específicas y comprobaciones locales en Chromium.
- La disponibilidad de videos, idiomas, subtítulos y descargas depende de los proveedores. Las nuevas rutas de extracción no garantizan reproducción para todos los títulos. Algunos servicios responden con límites de solicitudes.
- Titan puede devolver contenido incorrecto; no se implementó una validación visual del video recibido.
- Cast aún puede fallar con algunas fuentes o receptores. La relación de aspecto se aplica al reproductor local; la TV controla el formato durante Cast.
- El cambio experimental de prioridad al audio original fue revertido y no forma parte del comportamiento final de esta versión.
- IPTV todavía no está implementado y no forma parte de esta release.

## 1.4.0 · 2026-10-15

Esta versión reúne los cambios desde v1.3.0: adaptación a Cloudflare Pages, cuentas privadas con biblioteca sincronizada y mejoras del reproductor, las fichas y los subtítulos.

### Cuentas y biblioteca

- Acceso por nombre de usuario y contraseña, sin registro público.
- Mi lista, capítulos vistos y progreso sincronizados entre dispositivos mediante Cloudflare D1, con cola sin conexión y resolución de conflictos.
- Administración privada para crear cuentas, habilitarlas, deshabilitarlas y restablecer sus contraseñas desde la web.
- Mi cuenta abre un menú desplegable compacto, adaptado a celular.
- Cambio personal de contraseña con comprobación de la actual, doble ingreso de la nueva y botones para mostrar u ocultar los campos. La confirmación también se pide en administración.
- Los cambios de contraseña revocan las sesiones anteriores y conservan la biblioteca. Se quitó la importación de datos antiguos del navegador al menú de cuenta.

### Reproductor y fuentes

- Recuperación de cortes y congelamientos: reconexión y cambio de fuente conservando el minuto, sin descartar videos por comprobaciones previas.
- Mejor manejo de respuestas vacías, enlaces rechazados, listas HLS inválidas, reintentos y proveedores agotados.
- Selección manual de calidad respetada durante el buffering y restaurada al cambiar de fuente cuando existe una resolución equivalente.
- Ajustes compactos, altura según su contenido, iconos SVG y corrección del interruptor de siguiente episodio.
- Correcciones de Reproducir al cambiar de ficha y de navegación en Brave con extensiones que modifican el historial.

### Subtítulos

- Selector unificado para las fuentes del video, OpenSubtitles, Subtitle Cat y archivos locales, con indicación del subtítulo activo.
- Consultas y descargas de OpenSubtitles mediante la API del sitio; identificación de títulos por TMDB/IMDb para evitar películas homónimas, incluido Obsession.
- Comparación de versiones en español con datos de edición, episodio, FPS y tiempos reales del video. Se descartan incompatibilidades claras sin estirar ni desplazar automáticamente el texto.
- Español y español latino visibles por defecto; la casilla Mostrar otros idiomas permite consultar el resto y recuerda la elección.
- Mejor comunicación de errores y respaldo con Subtitle Cat cuando OpenSubtitles falla.

### Fichas, navegación y TV

- Acciones de reproducción y Mi lista junto a la información del título, con distribución adaptada a escritorio y celular.
- Botón compacto para marcar cada capítulo como visto junto a su episodio.
- El buscador vuelve al catálogo desde una ficha o el reproductor para mostrar los resultados.
- Cast disponible únicamente en el reproductor, con controles remotos, acceso autorizado del televisor a los medios, tipos MIME corregidos y avisos de carga fallida.

### Cloudflare y validación

- Adaptadores de Cloudflare Pages para proveedores, video y subtítulos, comando build:pages y configuración de D1 para cuentas.
- Compatibilidad de los adaptadores de Netlify conservada.
- Pruebas de regresión de cuentas, aislamiento, contraseñas, sincronización, navegación, fuentes, calidad, subtítulos y Cast; compilación y validación de recursos.

### Límites conocidos

- La disponibilidad de videos y subtítulos depende de servicios externos. Los controles de compatibilidad de subtítulos reducen errores evidentes, pero no garantizan sincronización perfecta entre todas las ediciones.
- Cast todavía puede quedar sin iniciar con algunas películas o fuentes en ciertos receptores, incluido el caso reportado con Xiaomi Mi Box. Esta release incluye las mejoras implementadas, pero no da ese problema por resuelto.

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
