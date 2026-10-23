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
