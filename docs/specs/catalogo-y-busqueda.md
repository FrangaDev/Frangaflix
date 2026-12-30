# Catálogo y búsqueda

## Navegación flotante

Seleccionar Inicio, Películas, Series, Anime o Mi lista abre la sección desde arriba,
incluso al volver a tocar la sección activa o al salir de una ficha. El desplazamiento
se reinicia de inmediato después de renderizar la vista, en celular y escritorio.

Todas las vistas de la aplicación comparten marca y controles fijos separados del fondo:
Inicio, Películas, Series, Anime, Mi lista, búsqueda y cuenta. La barra no dibuja una franja
opaca de ancho completo. Las vistas reservan espacio para mantener el contenido debajo de la
navegación. En la ficha, el panorama puede continuar por detrás de la barra.
En tablet de hasta 1000 px los botones se organizan en dos filas arriba; escritorio y modo TV
conservan su navegación superior. La tipografía y las opciones de cuenta existentes se mantienen.
En celulares (hasta 760 px, fuera de modo TV), las cinco secciones, lupa y cuenta se agrupan en
una barra inferior de iconos. Sus nombres siguen disponibles para lectores de pantalla. El fondo
usa vidrio oscuro con borde tenue y sombra. El fondo es sólido en navegadores sin desenfoque de
fondo. Los iconos conservan su contraste. La marca queda arriba y el contenido reserva espacio inferior para que la
barra no tape las últimas acciones. Se respeta el área segura del dispositivo.

La lupa transforma la propia barra flotante en el formulario de búsqueda y enfoca la consulta.
El campo ocupa el espacio de las opciones de navegación; en celular reemplaza la barra inferior,
manteniendo la marca arriba. En tablet reemplaza la segunda fila del header superior.
La lupa se desplaza a la izquierda y aparece la X de cierre.
La apertura usa revelado de 580 ms con desaceleración, y el cierre dura 160 ms. Las transiciones
se cancelan al interrumpir, redimensionar o cambiar la preferencia de movimiento. Sin Web
Animations o con movimiento reducido, el cambio es inmediato y conserva foco y funcionamiento.
Mientras la búsqueda está abierta, navegación/cuenta subyacentes son inertes; al cerrar se
restauran. El panel de sugerencias se alinea con el campo y respeta el ancho visible.
Reutiliza sugerencias
y búsquedas recientes, sin agregar otro servicio. Enviar, elegir una sugerencia, navegar,
abrir cuenta, salir con el foco o tocar fuera cierra el desplegable. Escape/Atrás del remoto
cierra primero la búsqueda y devuelve el foco a la lupa sin salir de la página. El botón de
cierre hace lo mismo; cerrar no borra la consulta. El menú de cuenta conserva su posición
junto al botón y sus funciones actuales, sin registro público.
En celulares, sugerencias/recientes y cuenta se abren encima de la barra inferior. La altura
visible de VisualViewport ajusta la barra para mantener el buscador sobre el teclado, y el panel
se reposiciona después del ajuste. El menú de cuenta limita su altura al espacio disponible y
permite desplazarse por su contenido. El cambio a escritorio elimina el desplazamiento móvil.

## Portada experimental

La portada revisada en `experimental/fgx-044-apariencia-catalogo` presenta un destacado seleccionable,
«Para ti» antes de las selecciones públicas de Movy, que conservan su orden: Top 10, series actuales y próximas, tendencias
semanales, plataformas, recién añadidos y mejor valorados. El Top 10 semanal usa los primeros diez
resultados de trending/all/week de TMDB. Las tendencias alternan películas y series populares, y mejor
valorados alterna películas y series con mejor puntuación, manteniendo el orden de cada lista
y quitando duplicados por tipo e ID. Cuando responde Movy, estas selecciones no se mezclan
con las colecciones del catálogo alternativo.
El encabezado del catálogo se estira en su contenedor para mantener el margen izquierdo también
cuando la barra pasa a una columna en celular. Conserva Barlow Condensed para títulos y portadas, Inter para texto y JetBrains Mono para
etiquetas y metadatos. Los carruseles admiten desplazamiento táctil, botones anterior/siguiente,
teclado y foco visible. El destacado admite deslizar horizontalmente con el dedo o lápiz en ambos sentidos, con
recorrido circular. Se ignoran movimientos cortos, verticales, cancelados y los que empiezan
sobre botones o enlaces. `touch-action: pan-y pinch-zoom` conserva el desplazamiento vertical
y el zoom; puntos y botones mantienen su interacción.

El destacado ocupa el ancho del catálogo dentro de un marco redondeado. Su altura se adapta
al espacio y a las acciones. El panorama conserva el recorte proporcional, con un foco diferente
en pantallas angostas. Cambiar de título funde los dos panoramas durante 480 ms y revela el texto
en 300 ms. Otra navegación cancela la transición anterior. Sólo hay un panorama al terminar. Los controles conservan su foco al cambiar de título o al sustituir el catálogo de respaldo
por descubrimiento. Si se renuevan sus opciones, el foco se restaura por acción o identidad del
título; si desaparece, se usa un punto cercano, y si queda un único título se lleva a Ver ficha. Los cambios manuales se anuncian
para lectores de pantalla; los cambios automáticos no generan anuncios repetidos.
Se precarga únicamente la imagen siguiente con prioridad baja cuando el movimiento está habilitado.
Los panoramas TMDB usan 780 o 1280 px según pantalla y densidad, y el original en pantallas amplias.
Los pósters TMDB usan tamaños de 342, 500 y 780 px. Si una variante falla, se vuelve al enlace
provisto por el catálogo. Estas mejoras también se aplican a la ficha.

El avance automático ocurre cada siete segundos, con pausa/reanudación manual. Se detiene
con mouse sobre el destacado, foco en sus controles, fuera de pantalla, pestaña oculta o fuera
de Inicio. Una ficha abierta impide avanzar. Al retomar empieza un intervalo completo, sin
acumular cambios atrasados. Una selección de un solo título no presenta controles de carrusel.
`prefers-reduced-motion` desactiva el avance automático y el desplazamiento animado, manteniendo
la navegación manual. La pausa es de la sesión de página y no se escribe en la cuenta.

Las recomendaciones de Inicio (Para ti, Top 10, tendencias, series, plataformas y colecciones)
usan los pósters originales en formato vertical 2:3, igual que búsquedas, Mi lista y Seguir viendo.
El ranking conserva sus números y la capa del marcador mantiene la proporción del póster.
Una imagen rota se retira sin reemplazarla por un backdrop; título y acciones siguen disponibles.
El formato no modifica los datos guardados del título ni agrega consultas de metadatos.

Inicio utiliza todo el ancho con los márgenes laterales del header. Las tarjetas se calculan
sobre el ancho de su fila (también en plataformas), descontando los espacios. Se utiliza una
densidad de 4,5 columnas desde 761 px; 5,6 desde 1100; 6,7 desde 1400; 9 desde 1800 y 11,2 desde 2400. En celular la densidad es 2,45: se muestran dos portadas y parte de otra para indicar que
se puede deslizar. Son aproximadamente un 10–12 % menores que en la disposición anterior. En modo TV se usan tres tarjetas
grandes por fila de escritorio. Seguir viendo conserva su ancho de tarjeta; las otras vistas
mantienen el contenedor limitado a 1600 px.

Las tarjetas usan las acciones habituales: abrir ficha y guardar/quitar de Mi lista, con marcador
rojo al estar guardadas. Guardar conserva el desplazamiento de cada carrusel y la plataforma
seleccionada. Las otras vistas siguen mostrando grillas, filtros y resultados de búsqueda.
Seguir viendo y los avisos agrupados de capítulos mantienen su comportamiento.

El selector de plataformas usa siete botones con logos locales, servidos desde `/platforms/`,
con título y selector alineados en escritorio y desplazamiento horizontal en celular. La selección
activa tiene contorno blanco; cada botón conserva nombre accesible, tooltip y `aria-pressed`.
Si falla un logo se muestra el nombre, sin impedir seleccionar la plataforma. Los controles
miden al menos 44 px (52 en escritorio, 64 en TV). Conserva consultas por demanda, resultados,
errores y reintentos; no agrega consultas a terceros para cargar los logos.

Los botones del header indican la sección activa con fondo neutro y texto claro, sin sombra
ni subrayado rojo. Conservan sus estados de foco y la tipografía.

## Para ti

Inicio muestra un carrusel personalizado antes del Top 10 para la biblioteca local o la cuenta
activa; se oculta mientras la cuenta carga o está bloqueada. Usa las tarjetas, acciones,
filtros y controles táctiles/de teclado existentes, con las mismas familias tipográficas.
El subtítulo indica si se basa en lo visto, en Mi lista o en ambos. Sin actividad invita a
guardar o reproducir títulos; con señales pero sin candidatos informa que las sugerencias
se actualizan al cargar más catálogo.

La recomendación se calcula en el navegador sobre títulos ya cargados del catálogo y de
descubrimiento, excepto la selección de próximas series. Deduplica por tipo e ID y combina
los géneros conocidos de las apariciones de cada título y de la caché de metadatos sin perder
etiquetas. Los IDs de género TMDB se convierten a nombres durante la normalización compartida.
Las colecciones Action, Sci-Fi, Comedy y Thriller del catálogo de respaldo aportan su género.
No se consultan metadatos adicionales para personalizar.

Las señales usan el mayor peso disponible por título: visto manualmente o reproducción
completada, 3; progreso de al menos 120 segundos, 2; Mi lista, 1. Se consideran hasta 60 títulos
ordenados por peso.
La afinidad suma géneros ponderados y una preferencia menor por película/serie; la puntuación
pública aporta un desempate pequeño y la identidad estabiliza los empates. Se muestran hasta
20 títulos únicos. Se excluyen todos los guardados, cualquier título con reproducción mayor
que cero y los marcados como vistos; marcar un episodio excluye su serie completa, aunque
un progreso menor a 120 segundos no alcance a formar una señal de afinidad.

La sección se recalcula al actualizar la biblioteca. Guardar una recomendación la retira del
carrusel y conserva el foco en la siguiente tarjeta, en la última disponible o en el encabezado
si queda vacío. Vaciar la biblioteca elimina también las señales de personalización. Se usan
lista, historial y vistos existentes, sin persistencia nueva, solicitudes de personalización
ni envío de la biblioteca a terceros.

## Datos de descubrimiento

`GET /api/frame/discovery`, también con el prefijo heredado `/api/frame/api/discovery`, carga
metadatos públicos desde la portada española de Movy. Solo se interpreta el JSON de
`__NEXT_DATA__`; no se ejecuta HTML ni JavaScript externo. Se devuelven títulos y selecciones
normalizados, nunca fuentes de video o cookies del proveedor. También se usan `upcomingTv`
y `recent4k` de esa misma respuesta pública. La segunda se muestra como «Recién añadidos»:
su etiqueta en Movy no garantiza calidad 4K en las fuentes nativas de Frangaflix.

Se reutilizan las selecciones públicas, no las recomendaciones personalizadas de cuentas de
Movy. No se intercambian datos de la cuenta, historial o listas con Movy. La consulta de
plataformas conserva el mismo endpoint y números de red públicos utilizados por la referencia;
la reproducción sigue usando nuestros proveedores. El catálogo es una selección de la portada,
no una réplica completa de toda la biblioteca ni una garantía de disponibilidad.

`?platform=netflix|primevideo|hbomax|disney|appletv|paramount|hulu` consulta las series de la red
correspondiente en la API pública de metadatos `https://db.wecollege.net/3/discover/tv`, utilizada
por la referencia. Los números de red y los parámetros de idioma/página están fijados en el
servidor; la ruta no acepta URLs, identificadores de red ni parámetros arbitrarios del cliente.
Estas selecciones indican la red de la serie; no garantizan exclusividad, disponibilidad por país
ni una calidad de reproducción concreta.

Las rutas pasan por la autenticación, método y origen de Frame. Cada fetch del servidor tiene un límite de
10 segundos combinado con la cancelación del llamador, redirecciones desactivadas y respuesta
acotada a 2 MB antes de parsear. Un rechazo por HTTP o tamaño anunciado cierra el cuerpo sin
consumirlo; un fallo al cerrar no sustituye el diagnóstico del rechazo original. Las imágenes solo se conservan si remiten a imágenes de TMDB;
se desenvuelve el proxy de imágenes de la referencia y se generan URLs directas a TMDB.

Cache API guarda durante 15 minutos solo metadatos públicos normalizados. Las respuestas al
navegador son privadas y no se cachean. No hay migraciones, variables nuevas ni cambios en D1.
La versión de caché v4 evita reutilizar respuestas de versiones anteriores. Una falla al leer, interpretar o guardar la caché no descarta una consulta válida. Cada plataforma se consulta bajo demanda y se conserva en memoria. Ante una falla muestra un
reintento; una selección vacía se informa explícitamente. El catálogo inicial y el catálogo
habitual siguen disponibles si falla la carga de descubrimiento, que corre en paralelo.

## Anime

Anime carga su propia selección al entrar, sin depender de `popular_anime`/`airing_anime`
del catálogo habitual. Presenta series y películas por separado con las tarjetas nativas,
filtros y acciones de biblioteca existentes. Conserva los resultados en memoria durante la página.
Mientras espera muestra carga; ante fallo o respuesta vacía ofrece Reintentar. Una respuesta
que llega después de cambiar de sección, buscar o abrir una ficha no reemplaza esa vista.

`/api/frame/api/discovery?category=anime` consulta dos destinos fijos en el mismo proveedor
público de plataformas: `discover/tv` y `discover/movie`, con género 16, idioma original `ja`,
idioma de metadatos `es-ES`, popularidad descendente y página 1. Es una selección de animación
japonesa; no incluye necesariamente todos los países/títulos del catálogo de anime de Movy.
Solo devuelve IDs numéricos TMDB con tipo `tv`/`movie`, compatibles con las fichas y proveedores
nativos. No convierte IDs de AniList ni slugs de anime en IDs TMDB.

Aplica autenticación, origen, timeout, límites de tamaño y caché pública de 15 minutos del
descubrimiento, con clave separada. La categoría no se combina con plataforma ni admite otros
valores o parámetros. Ante 502 el navegador puede recuperar las dos selecciones públicas con
las mismas restricciones del respaldo de plataformas; nunca ante rechazo de sesión.

## Recuperación de plataformas

Si la ruta propia responde 502 al consultar una plataforma conocida, el cliente intenta la misma
API pública de metadatos desde el navegador, con un límite independiente de 8 segundos. No se
activa para rechazos 400/401/403/429, otras rutas o URLs/parámetros arbitrarios. El servidor
sigue siendo el primer intento y conserva su autenticación. Una respuesta válida del servidor,
incluso una selección vacía, no produce una consulta duplicada.

El respaldo usa CORS normal, `credentials: omit`, `referrerPolicy: no-referrer`, redirecciones
desactivadas y solo el encabezado Accept. No se mandan credenciales, historial, listas ni pases
de reproducción. La tabla de plataformas, normalización, allowlist de imágenes y límite de
2 MB viven en `src/shared/discovery-catalog.js` y se aplican en ambos transportes. El respaldo
puede fallar si el proveedor rechaza el origen, CORS o la red del usuario; no se intenta saltar
esos controles.

Los errores del servidor distinguen formato, tamaño, red y HTTP del proveedor mediante códigos
fijos, sin detalles internos. Si fallan ambos intentos, «Copiar diagnóstico» entrega plataforma,
versión y códigos de ambos transportes. No copia URLs de video, cookies, sesión o historial;
si el portapapeles no funciona se muestra texto seleccionable. «Reintentar» repite ambos intentos.

Los nuevos títulos participan de identificación por ruta, sugerencias de búsqueda y filtros.
Las consultas y la reproducción continúan usando los contratos actuales del catálogo/reproductor.

## Huecos conocidos

La extracción de la portada depende del formato público de Movy. Si cambia, se conserva el
catálogo habitual. No se verificó desde este entorno la API de las otras plataformas: el proxy de
red responde CONNECT 403 para `db.wecollege.net`. El preview de Cloudflare debe comprobar ese
acceso; los estados y las carreras se cubrieron con respuestas simuladas. FGX-046 también comprobó en Chromium la recuperación de las siete plataformas ante 502 y el doble fallo con diagnóstico, interceptando las respuestas de red. No constituye verificación del acceso real desde Pages o desde la red del usuario.

En Chromium se comprobó la aplicación completa con metadatos reales previamente obtenidos y
sesión local simulada. Las imágenes y fuentes externas se bloquearon en esa prueba: se verificó
la familia CSS y la distribución, no la descarga visual de esos recursos desde producción.

## Respuestas concurrentes de descubrimiento

Inicio puede mostrar descubrimiento aunque el catálogo habitual no esté disponible. Los datos
válidos de una plataforma recibidos en la portada limpian errores anteriores y se muestran
incluso si queda una consulta individual pendiente; un fallo tardío no oculta esos datos.

Terminar una plataforma distinta de la seleccionada no reconstruye el carrusel actual.
Los nuevos títulos actualizan Para ti y los años disponibles sin requerir navegación manual.
La actualización conserva el año seleccionado, el foco por título/acción y el desplazamiento
horizontal de las secciones reemplazadas. Si una sugerencia deja de pertenecer al resultado,
el foco vuelve al encabezado de Para ti. Las verificaciones de estas carreras usan respuestas
controladas, sin depender de disponibilidad de proveedores externos.

## Carga inicial y actualizaciones

El respaldo local, la portada remota y el descubrimiento se solicitan en paralelo. Si el remoto llega primero, el respaldo tardío se descarta. Cinemeta conserva dos consultas concurrentes y agrupa los resultados que llegan dentro de 75 ms. Cuando se completan las consultas se muestran los cambios pendientes. Los filtros agrupan actualizaciones de metadatos durante 150 ms y conservan el selector de años mientras sus opciones sigan iguales.

Inicio conserva en memoria una versión por fila pública. Se reutiliza cuando coinciden los títulos filtrados y sus datos, el orden, los indicadores de favoritos y progreso y la cuenta. Para ti se recalcula con la biblioteca actual. Se conservan en memoria hasta 1024 direcciones de imagen ya validadas, sin parámetros de consulta. No se persisten en el navegador.

## Presentación y biblioteca (FGX-129)

Las tarjetas muestran progreso parcial sin superponer la sinopsis al pasar el puntero o enfocar con teclado. Mi lista permite filtrar por estado y marcar películas vistas. Para evitar considerar terminada una serie por un único capítulo se requieren los episodios disponibles en la ficha en memoria y sus marcas de visto. No se consultan fichas en masa. El historial de la cuenta agrupa por día local y cuenta las reproducciones completas y parciales de las páginas cargadas. Las transiciones adicionales respetan la preferencia de movimiento reducido.

En Seguir viendo, el foco de teclado y el puntero muestran el icono de reproducción. La barra de progreso tiene extremos redondeados y un degradado de color.

## Calendario y actividad (FGX-133)

En Mi lista, el calendario usa las fechas de los próximos 90 días de las series favoritas ya consultadas para los avisos. Los avisos se muestran dentro de la web. Las recomendaciones siguen utilizando historial, vistos y favoritos.

Tu cuenta muestra el tiempo de reproducción de los últimos 7 y 30 días con corte diario UTC−3. Al reproducir en el reproductor web se envían mediciones por cuenta y proveedor. Se guardan agregados diarios en playback_usage sin títulos ni enlaces. Los administradores ven actividad reciente (75 segundos), GB estimados y hasta 60 grupos diarios de errores por proveedor. El panel abierto consulta cada 30 segundos. Los GB se estiman por tamaño, duración y velocidad, con 4 Mbps como referencia cuando faltan datos. La información es aproximada y no representa facturación ni tráfico real de red.

## Exploración (FGX-134)

El catálogo incluye búsqueda por actuación y dirección mediante el primer resultado de persona, próximos estrenos de películas y filtros de películas y series por plataforma en Argentina. Se reutiliza el servicio de metadatos de descubrimiento. La búsqueda general conserva sus consultas recientes por cuenta. Las colecciones identificadas se ordenan por fecha de estreno y se conservan las sagas locales. Si no hay datos de colección la ficha funciona sin esa sección.

### Inicio panorámico (FGX-135)

En Inicio web, el destacado visible ocupa el ancho disponible desde arriba. El texto y los controles se adaptan al ancho. La barra activa sigue el ciclo de siete segundos y queda estática al suspender el avance. En escritorio, si no hay filas personales visibles, los filtros y la exploración cerrados comparten una línea. TV conserva su presentación.

### Personalizar inicio y reproducción web (FGX-136)

El orden de las filas de descubrimiento y el filtro de terminados se guardan por cuenta en el navegador. Los destacados respetan el filtro. Solo se ocultan series si se conocen sus episodios y están todos vistos. Seguir viendo usa la miniatura del episodio en caché, el fondo o el póster, en ese orden. Para ti puede incluir una fila adicional por afinidad de género con un título reciente cuando hay suficientes resultados diferentes.

El Top 10 destaca el puesto y las novedades indican su procedencia. Al interactuar se preparan hasta dos portadas adicionales por evento salvo con ahorro de datos. Se conservan hasta 32 filas públicas y 80 entradas por caché de fichas y extras. El reproductor muestra el cuadro disponible más cercano dentro de cinco segundos sin buscar en la fuente ni abrir conexiones.

### Buscar por personas y sagas (FGX-138)

Las sugerencias ofrecen actor, dirección y saga. Se puede escribir actor, director o saga seguido de dos puntos y el nombre. Las sagas conocidas se resuelven localmente. Las sugerencias reutilizan la primera página durante dos minutos y evitan consultar si hay suficientes coincidencias locales por prefijo. Las búsquedas recientes se conservan por cuenta en el navegador.

En Explorar se combinan plataforma y tipo con género, año y puntuación de Filtros. Las consultas de exploración se reutilizan cinco minutos. Completar metadatos se inicia manualmente y consulta hasta 80 títulos únicos con dos trabajadores.

## FGX-140

Seguir viendo conserva la ficha y quitar, sin botón de Mi lista. Las imágenes horizontales de TMDB usan tamaños adaptativos. La ficha presenta el próximo estreno con fecha conocida. En títulos y favoritos se admite filtrar el año entre paréntesis, por ejemplo Duna (2021). Los títulos con números sin paréntesis conservan la búsqueda habitual.

## Recomendaciones y tendencias semanales (FGX-142)

Las doce reproducciones válidas más recientes reciben un refuerzo decreciente de hasta 0,75 sobre el peso base. Se excluyen también títulos con siguiente episodio pendiente. Con seis o más sugerencias, Porque viste puede reservar hasta un tercio, con un máximo de doce, priorizando géneros compartidos con una reproducción reciente. No repite las tarjetas de Para ti.

En cuentas autenticadas, Tendencias en Frangaflix muestra hasta diez títulos de la semana presentes en el catálogo cargado. Se aplican las mismas exclusiones personales antes de reservar la fila. No aparece si no hay coincidencias visibles. El inicio no espera la respuesta y el cálculo personal funciona aunque falle la consulta.

## Películas próximas (FGX-143)

El desplegable Explorar conserva un carrusel propio de próximas películas con fecha y cuenta regresiva, independiente de búsquedas de personas o plataformas. Se reutilizan la consulta de estrenos existente y su caché de cinco minutos. La apertura de la portada por sí sola no inicia esa carga.

## Presentación web

El ingreso se abre en un diálogo centrado. La navegación móvil identifica con texto la sección activa. Durante la carga inicial y las búsquedas se muestran siluetas de tarjetas. La ficha toma el color de una miniatura de 8 × 5 generada desde el panorama ya cargado. La decoración es opcional y la apertura respeta la preferencia de movimiento reducido.

## Instalación

Desde Tu cuenta o el pie de página se solicita al navegador instalar Frangaflix. Si falta el aviso nativo se explica cómo hacerlo manualmente. En modo independiente se ocultan ambas opciones. La pantalla sin conexión permite reintentar la misma ruta de inicio, ficha o reproducción. El trabajador de servicio no almacena sesiones, API ni videos.

## Movimiento en la web

Desde 1050 píxeles, el carrusel utiliza su única precarga para mostrar el próximo destacado seleccionable. El fondo anterior permanece durante la decodificación y el título sigue disponible para lectores de pantalla al mostrar el logo. El cambio de sección, temporada o vista de episodios activa una transición breve. Se respeta la preferencia de movimiento reducido y se excluye el modo TV.

Al guardar o quitar un favorito en Inicio, se actualizan los marcadores y se recalcula Para ti. Las filas públicas permanecen montadas para conservar el foco y el desplazamiento horizontal. Se invalidan las entradas de caché afectadas para evitar marcadores desactualizados al volver a Inicio.

## Apariencia cinematográfica

En Tu cuenta, Apariencia guarda en este navegador el acento, el tamaño de portadas, las columnas de escritorio, el movimiento, la luz ambiental y el modo rendimiento por cuenta. Las columnas explícitas prevalecen sobre el tamaño en escritorio y se excluyen las filas especiales como Top 10 y Seguir viendo. El modo rendimiento pausa la rotación y la precarga del siguiente destacado y reduce los efectos. La preferencia del sistema de reducir movimiento tiene prioridad.

El destacado separa Reproducir, Más información y Mi lista. Usa la temporada y episodio de la biblioteca para reanudar. La calidad solo se indica si consta en el catálogo. La iluminación de las portadas usa una miniatura de la imagen ya cargada, sin solicitudes adicionales.

## Estabilidad visual de las portadas (FGX-152)

Las filas públicas reutilizan tarjetas dentro de la misma cuenta, modo y opciones. Al cambiar la portada se conserva la imagen cargada hasta que la nueva esté disponible. El catálogo recuerda las últimas 2048 imágenes para evitar repetir la entrada al reconstruir filas. Se respetan las preferencias de movimiento reducido.

## Indicadores de apertura (FGX-155)

Los desplegables usan una flecha vectorial centrada que gira al abrir secciones. Los selectores simples reservan espacio a la derecha y conservan el control nativo en colores forzados.

## Fondo de las fichas (FGX-158)

La imagen panorámica se funde con el fondo oscuro mediante un degradé neutro. Las fichas no generan un halo de color bajo la imagen, independientemente de la preferencia de iluminación de las portadas.

## Catálogo independiente (FGX-159)

Las rutas internas /api/frame mantienen compatibilidad con clientes anteriores. Inicio, búsqueda, fichas y temporadas usan db.wecollege.net con metadatos en español e identificadores TMDB. Las búsquedas no se guardan en la caché compartida. Inicio, fichas y temporadas se reutilizan hasta 30 minutos por centro de datos. El inicio parcial dura dos minutos. Se mantienen el catálogo local, el descubrimiento y las listas configuradas de Cinemeta.

Los enlaces directos a títulos se resuelven por tipo e identificador. El reproductor propio reemplaza al modo externo. El proxy de FrameXTV permanece bloqueado, incluso para solicitudes antiguas. En Cast los subtítulos externos del proveedor requieren acceso directo desde el receptor. Subtitle Cat y OpenSubtitles mantienen sus rutas específicas.

## Fotos del reparto (FGX-160)

Las fichas admiten retratos TMDB relativos y completos. Si faltan, se consultan los créditos del mismo título. Las series identificadas también pueden usar el reparto de TVMaze. Los retratos se solicitan en tamaño de perfil y se intenta la imagen original si falla la miniatura.

## Géneros populares

Debajo del Top 10 se ofrece una fila reordenable de doce géneros. Al elegir uno, se muestran coincidencias locales y se amplía la selección desde el catálogo de descubrimiento, sin restringirla a una plataforma. Terror, romance y suspenso consultan películas y conservan series locales etiquetadas. Las respuestas tardías no reemplazan la elección actual.

## Frase de catálogo

En la web se puede elegir sección, géneros simultáneos, años o décadas alternativos, país de origen y orden. La opción Borrar frase vuelve al catálogo de la sección. Inicio, Mi lista, búsqueda y TV mantienen sus filtros. Anime combina animación japonesa de cine y televisión cuando el género está disponible. Las peticiones usan parámetros validados, dos consultas simultáneas por selección y paginación. Si falla el catálogo se pueden mostrar coincidencias locales sin inferir el país del idioma.

## Colecciones de películas

En Películas sin filtros, cada colección abre sus títulos por orden de estreno. Se cuentan como vistas las películas marcadas o completadas en el historial de la cuenta. Volver a pulsar la colección o elegir «Ver todas las películas» restaura el listado general.

El Top 10 semanal de películas y series queda fijo después de Para ti y antes de Cinemeta. Conserva los puestos al aplicar filtros. Si solo hay una copia estática o falta la lista semanal, se muestra el Top 10 de Movy alternando películas y series populares o, en su defecto, sus tendencias generales. La selección del carrusel principal es independiente.

Si tampoco responde Movy, se alternan las películas y series populares disponibles de Cinemeta, respetando el orden de cada lista. La fila se identifica como Top 10 de populares y se reemplaza cuando llega el ranking semanal.

Inicio oculta el panel manual de estrenos, plataformas y personas. El carrusel por plataforma y la búsqueda general se mantienen.

Los carruseles se pueden arrastrar con el botón principal del mouse. Las filas siguen el movimiento y desaceleran al soltar salvo con movimiento reducido. En destacados, un gesto horizontal cambia un título. Se conservan las flechas.

## Exclusivos por plataforma

Se consultan películas y series, incluida animación japonesa de ambos formatos. La fila muestra una selección de hasta 24 candidatos por popularidad, sin duplicados por tipo e identificador. Se verifica la disponibilidad por suscripción en Argentina (Hulu en Estados Unidos). Se excluyen títulos compartidos con otros servicios por suscripción, con anuncios o gratuitos. Alquiler y compra no afectan la selección. La exclusividad es territorial según los datos disponibles, independiente de la productora. Se reutiliza la caché pública durante 15 minutos.

### Directorio de colecciones

En Películas, «Ver todas» abre el directorio con búsqueda por saga, título o categoría y un selector de género o universo. Al volver se conserva la búsqueda. Cada tarjeta indica progreso de la cuenta. Una misma película comparte estado en todas las colecciones. «Continuar» reproduce la primera pendiente en el orden elegido. Las cronologías son alternativas editoriales al orden de estreno. La Saga del Infinito, la del Multiverso y el universo cinematográfico de Marvel muestran sus fases en orden de estreno.

### Filtros y mantenimiento de colecciones

En Películas, la selección de géneros filtra el carrusel y el directorio. Una misma película debe reunir todos los géneros. Los otros filtros de la frase se aplican a títulos individuales. Al abrir la colección se conserva el contexto de la saga completa.

Al abrir una saga compatible se consulta su colección de TMDB si han pasado 24 horas desde la última revisión correcta. Ante errores se conservan los datos y se espera 15 minutos. Se identifican estrenos futuros y se omiten al continuar. Las cronologías manuales se desactivan si cambia la composición para no aplicar un orden incorrecto.

Administración → Configuración → Colecciones de películas permite crear, editar, ocultar, restaurar, agregar o quitar películas y forzar una revisión. Las modificaciones son globales por entorno y se aplican al recargar. Los universos compuestos usan reglas editoriales de pertenencia y pueden ajustarse manualmente.

## Continuidad de reproducción (FGX-190)

Seguir viendo se dibuja desde el historial antes de consultar el catálogo. Las tarjetas intentan la imagen original, el póster y un reintento diferido, con el título como respaldo. El navegador conserva hasta 100 imágenes públicas de TMDB de tamaños admitidos.

Al continuar con progreso pendiente se busca la fuente anterior entre las disponibles del proveedor habilitado. Se conserva un identificador opaco o una referencia derivada de los metadatos, nunca el enlace temporal. La selección manual tiene prioridad. Otro episodio empieza sin esa selección.

Se prioriza la panorámica de la película o serie. Si falta en el historial, se busca en Mi lista, las fichas recientes y el catálogo local por tipo e identificador. La imagen del episodio queda como respaldo antes del póster vertical.

En Seguir viendo, la primera y la última portada se amplían hacia adentro para conservar sus bordes visibles al pasar el mouse (FGX-191).

### FGX-195

Se admiten títulos originales y personas en la búsqueda. Inicio combina sugerencias de sagas con tendencias internas agregadas de siete días entre títulos del catálogo disponible. Las sagas con cronología definida ofrecen orden narrativo. Las fichas muestran tiempo pendiente si hay duraciones.

### FGX-196

Las sugerencias se agrupan por tipo conservando la primera categoría por relevancia. El género favorito aparece si quedan tres títulos adicionales. Hay catorce cronologías adicionales, orientativas en universos con líneas paralelas. Se mantienen 24 colecciones dinámicas y 120 metadatos de saga en memoria.

### FGX-197

Mi lista organiza favoritos en listas de hasta 100 títulos con orden y tiempo estimado sobre datos conocidos. La campana conserva hasta 80 avisos por navegador y cuenta. Los estrenos dependen de fechas conocidas y las novedades de series se obtienen del calendario de Inicio y Mi lista.
