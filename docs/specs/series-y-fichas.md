# Fichas de series

La tarjeta del catálogo abre inmediatamente la ficha con título, portada y sinopsis
disponibles. El listado confirmado de temporadas y episodios se carga aparte y
mantiene Reproducir bloqueado hasta tener una selección válida. Una URL de un título
que todavía no está en el catálogo local requiere primero buscar su identidad.

## Identidad y carga

Con un IMDb conocido o recordado, se consultan Cinemeta y el lookup de TVmaze en
paralelo. Un ID TMDB contradictorio rechaza la ficha. Si TVmaze falla, se usan los
episodios de Cinemeta sin repetir inmediatamente el mismo lookup.

Sin IMDb, se buscan identidades y fichas de TVmaze, y se inspeccionan hasta ocho
candidatas con cuatro consultas simultáneas por lote. La identificación compartida
con subtítulos usa el mismo límite. Una coincidencia exacta por ID TMDB permite
continuar y cancelar las candidatas restantes. Si no hay coincidencia por ID,
se conservan las comprobaciones de título/año y la selección manual ante ambigüedad.

TVmaze entrega episodios y temporadas en paralelo. Sólo se muestran episodios
numerados reales, sin inventarlos a partir de cantidades anunciadas. Las fuentes
que agrupan temporadas por años consultan las temporadas del proveedor para
conservar la numeración reproducible y mapear enlaces antiguos por episodios
identificados. Ver [cuentas y continuidad](../cloudflare-accounts.md).

## Presentación y cancelación

La ficha de película o serie aprovecha la imagen panorámica ya disponible en el
catálogo como fondo decorativo a todo el ancho, con degradado inferior hacia el
fondo oscuro. Conserva el póster vertical, la información y las acciones existentes.
No agrega consultas de metadatos para buscar imágenes. Si falta o falla la imagen,
se conserva la composición habitual; una carga tardía de otro título se descarta.
El panorama se omite al abrir directamente la reproducción y se oculta en modo cine.
El panorama llega al borde superior detrás del [header flotante](catalogo-y-busqueda.md#navegación-flotante).
El regreso usa una flecha circular con nombre accesible Volver, debajo de la navegación.
El tipo (Película/Serie) se muestra junto al año y la puntuación, sin una etiqueta flotante.
La imagen se extiende hasta la zona de Mi lista con un pequeño margen para terminar el
fundido. Se recalcula al cargar y al cambiar el tamaño del resumen, sin desplazar póster,
título ni acciones; cambiar de ficha desconecta la observación anterior.
Las fichas sin imagen conservan espacio superior para el header; reproducción reserva ese
espacio para evitar superponer la navegación y el reproductor.

Reparto y sugerencias se consultan en paralelo al listado y se muestran en cuanto
llegan. Su fallo no impide cargar episodios. Si no hay sugerencias remotas, se
intentan las del catálogo local y luego las relacionadas por género.

Cerrar o cambiar de título cancela la carga anterior. Las respuestas tardías se
descartan antes de modificar la ficha. Las fichas completas se reutilizan en la
caché en memoria de Metadata; las identidades confirmadas se recuerdan localmente.

## Explorador de episodios

La ficha presenta un selector de temporada y controles de búsqueda, orden y vista. La lista
usa filas de fondo #181818 dentro de una caja con scroll vertical propio y contención de
overscroll. Su altura máxima es min(32rem, 58dvh), 40rem desde 1100 px y 42dvh hasta 560 px
para dejar espacio a los controles y a la barra inferior del celular. La lista no alarga la página al
cargar más episodios. La vista de cuadrícula presenta tarjetas en una fila horizontal, con
scroll táctil, flechas, teclado y títulos/descripciones de hasta dos líneas.

La búsqueda filtra localmente los episodios confirmados de todas las temporadas. Acepta
palabras del título sin distinguir mayúsculas o tildes, un número de episodio entre temporadas,
o un código exacto como T2 E3, S2E3 o 2x03. Los resultados muestran temporada y episodio.
Cerrar/borrar la búsqueda o elegir otra temporada vuelve al listado de esa temporada.
Escape/Atrás desde el campo cierra primero la búsqueda, sin navegar ni controlar el video.

El orden puede alternarse entre fechas más antiguas o más recientes; empates usan temporada
y número. Fechas ausentes o inválidas quedan al final, ordenadas por esos números. El filtro
y el orden se aplican sobre una copia: no modifican los datos, el episodio seleccionado,
la siguiente reproducción ni los contadores de temporadas. Cambiar el tipo de vista tampoco
consulta fuentes de video o metadatos adicionales.

Se muestran inicialmente hasta 24 resultados y «Mostrar más» agrega otros 24 dentro de la
misma caja. Cambiar consulta, orden o temporada reinicia el lote y el scroll. Actualizar vistos
conserva foco y posición. La preferencia de vista vive durante la página; cargar otra ficha
limpia búsqueda/orden. Mientras no hay datos confirmados, los controles nuevos se deshabilitan
y se conservan la carga, error y reintento existentes. Los episodios futuros permanecen
visibles pero no permiten reproducir ni marcar vistos; los clics en resultados de cualquier
temporada usan sus números reales. Las miniaturas fallidas mantienen su número de episodio.

## Avisos de capítulos recientes

Inicio y Mi lista muestran un desplegable inicialmente cerrado con estrenos de
las series guardadas durante los últimos 30 días. Sólo cuentan episodios no vistos
con fecha válida ya estrenada; se excluyen fechas futuras y duplicados. Se consultan
dos series a la vez y se reutilizan los resultados durante una hora.
La caja comparte tamaño, fondo, borde y espaciado con «Filtros y ordenamiento»;
los encabezados de ambas usan la tipografía de «ELEGÍ QUÉ VER».

Hay un aviso por serie y temporada con la cantidad de capítulos y sus números,
comprimiendo consecutivos en rangos (E5–E8) y conservando los huecos (E5, E7 y E9).
La acción abre el primer capítulo pendiente por numeración. Cada grupo muestra la
fecha del último estreno y se ordena por esa fecha. El contador del desplegable
separa avisos y capítulos; el de Mi lista cuenta avisos agrupados.

Cada aviso se puede borrar sin marcar los episodios como vistos ni modificar su
progreso. El borrado descarta sólo los capítulos incluidos, por lo que un estreno
posterior genera un aviso nuevo. Los descartes viven en localStorage separados por usuario, serie,
temporada y episodio. Se conservan al recargar o actualizar las fichas y se pueden
restaurar desde el mismo desplegable. Caducan a los 30 días y se mantienen sólo en
memoria si falla localStorage. Los contadores omiten avisos descartados. Cambiar de
cuenta limpia el estado visible y carga los descartes de su propietario.

## Huecos conocidos

La primera consulta sigue dependiendo de la red y de servicios externos. En las
series con temporadas por año hay que confirmar todas las listas del proveedor.
Abrir una ficha no confirma la disponibilidad de video ni acelera su servidor.

## Identidad y progreso (FGX-129)

La ficha muestra el título original en texto sin sustituirlo ni acompañarlo con un logotipo. La miniatura del episodio que coincide con el progreso parcial muestra su barra. El tráiler sigue requiriendo una acción explícita.

### Series y presentación web (FGX-137)

El indicador de temporada distingue pendiente, en progreso, al día, completa y próximamente según episodios conocidos y vistos. El calendario de 90 días agrupa por semana y día y abre la ficha en el episodio elegido. Se reconocen marcas adicionales de introducción y resumen, manteniendo la cuenta regresiva de diez segundos si el avance automático está activo.

La portada puede mostrar el logo aportado por el catálogo o identificado mediante IMDb, conservando el título. Las fichas usan la imagen disponible para iluminar el fondo. Las animaciones de marca, entrada y espera respetan movimiento reducido.

## Calendario semanal y avisos (FGX-143)

En Inicio y Mi lista se agrupan los próximos episodios de las series guardadas por semanas de lunes a domingo con estrenos conocidos, hasta 90 días. Se puede consultar todo el período. Las fechas sin hora se interpretan como el día civil local. Cuando hay un instante preciso se muestra la hora del dispositivo y, durante el día del estreno, el tiempo restante en horas y minutos.

Al llegar el estreno pasa al bloque de avisos internos si está pendiente. El reloj se actualiza cada minuto en la página visible sin pedir metadatos nuevos. Los avisos de hoy se destacan en el encabezado. No se envían notificaciones fuera de la página. Las fechas no garantizan disponibilidad de fuentes.

## Temporadas y capítulos (FGX-161)

Para un IMDb conocido, la carga de temporadas y episodios comienza en cuanto TVMaze devuelve la serie correspondiente. Sin IMDb, se adelanta solo la lista de una coincidencia única por nombre y año disponible. Se exige confirmar el identificador TMDB para omitir la espera de la búsqueda secundaria. Si no coincide, se conserva el proceso de comprobación y selección habitual. Las consultas simultáneas de la misma serie e identidad comparten una petición con cancelación independiente.

En la lista web, el número se separa del título y la miniatura se funde con la fila. La búsqueda mantiene el código de temporada y episodio. Solo se muestra una valoración del episodio si el catálogo aporta una nota positiva de hasta diez.

Por encima de 800 px, el explorador web ocupa el 92 % del ancho de la ventana. Las miniaturas de lista se desvanecen antes del borde derecho, conservando visibles los indicadores de progreso.

En web, la ficha con fondo muestra el logo disponible sin desplazar el título. El reparto puede expandirse a una cuadrícula y los nombres con identificador TMDB abren la filmografía integrada. El carrusel renueva el logo al cambiar de título y conserva el texto ante errores.

El logo se coloca sobre el borde superior del resumen con separación propia y sin superponerse al póster o al texto.

En escritorio se anticipa la ficha tras 380 ms sobre una portada, con una precarga simultánea y al menos 1,8 segundos entre inicios. El modo rendimiento y el ahorro de datos desactivan esa precarga. La consulta se comparte con la ficha y la carga de temporadas. Se conservan hasta 80 fichas con fotos. El reparto admite rutas relativas de TMDB y créditos separados si falla la ficha. Los nombres con identificador abren la filmografía en la página y mantienen un enlace externo alternativo.

El enlace Ver tráiler se muestra junto a Mi lista cuando hay un tráiler disponible. Los episodios vistos siguen indicados en las tarjetas sin una fila adicional debajo del explorador.

## Selector de temporadas

La ficha web distingue la temporada activa y alinea el conteo de episodios a la derecha en navegadores con base-select. En los demás se conserva el menú del sistema. La navegación por teclado mantiene una señal de foco.
