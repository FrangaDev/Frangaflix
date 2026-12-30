# Reproducción y recuperación de fuentes

El reproductor propio muestra una barra flotante con la línea de tiempo y el
reloj en la primera fila. Los controles de reproducción se agrupan a la izquierda
y las herramientas a la derecha. El título aparece como texto monoespaciado sobre
el video. La barra, Ajustes y el selector de servidor comparten el estilo glass de
Frangaflix y sus controles se adaptan a pantallas angostas.

Si la barra flotante coincide con los subtítulos, el reproductor los acomoda
por encima. Cuando se ocultan los controles, los subtítulos vuelven a la
posición configurada, limitada por el borde inferior del video.

## Flujo

Al elegir una película o un episodio, el reproductor propio inicia la consulta de fuentes por
`/api/frame/api/stream`. Para Barbarian espera esa respuesta: Pages consulta la
API y, si falla o demora 800 ms, inicia su propia extracción alternativa. Así devuelve fuentes
con conexión firmada sin depender de servicios de extracción en el navegador. Si ambas rutas de
Pages fallan, el navegador conserva su extractor como último respaldo, bajo el techo global de 60 s.
Para los demás proveedores, si la API no responde con fuentes en 800 ms, inicia también el extractor alternativo
del proveedor y usa la primera respuesta con fuentes utilizables para iniciar la reproducción. Si la
otra consulta también responde, sus fuentes se normalizan y agregan como alternativas durante la
misma búsqueda y proveedor; no se guardan enlaces ni se espera su resultado para empezar. Las
ciudades del extractor de Barbarian también se entregan por etapas: la primera con fuentes
permite empezar y las restantes agregan alternativas y subtítulos nativos sin bloquear la carga. En
Automático prueba los proveedores ordenados por su historial local; Bowler queda fuera de ese modo
y solo se consulta por selección manual. Las fuentes obtenidas se ordenan y se prueban desde el
reproductor, sin preflight que descarte enlaces.

Automático consulta hasta tres proveedores simultáneos. Al elegir uno cancela las consultas
pendientes de los otros, sin contarlas como fallos ni agotarlas: pueden consultarse nuevamente
si el proveedor elegido no reproduce. Sólo se excluyen los que fallaron de verdad y el proveedor
cuyas fuentes se agotaron. Una respuesta tardía pertenece a su búsqueda y proveedor; no puede
agregarse a una recuperación posterior ni volver a mostrar carga sobre un video que ya reproduce.

El perfil **Máxima calidad** prioriza resolución entre las fuentes iniciales del mismo idioma,
conservando el orden de fiabilidad como desempate. Una fuente de mayor resolución declarada que llega después se
prueba conservando el minuto, sin empeorar la prioridad de idioma. Si la fuente anterior ya
reproducía, queda disponible como respaldo si la mejora falla. No cambia automáticamente una
fuente o resolución elegida manualmente, un video pausado ni una sesión Cast. En Equilibrado/Estable, las
alternativas se agregan al selector sin interrumpir el video.

En Royal Champion I, el menú **Ajustes → Calidad** reúne los niveles de la lista HLS actual
y las resoluciones anunciadas por hasta seis listas maestras alternativas. El reproductor consulta
esas listas en el mismo origen después de cargar la lista inicial. Conserva los resultados durante
la reproducción y ofrece una opción por resolución. Si el nivel elegido está en otro servidor de
Royal Champion I, cambia a ese servidor, aplica el nivel y conserva el segundo de reproducción.
Automática sigue usando la adaptación HLS del servidor activo. Las opciones dependen del título
y de los manifiestos que respondan. En navegadores con HLS nativo, el navegador gestiona la calidad.

Los enlaces de `api.framextv.tech/api/proxy` se convierten en `/api/frame/media`. Esa ruta reescribe
también las referencias de listas HLS maestras y variantes, segmentos y claves, para que el
navegador no tenga que acceder al dominio bloqueado. La ruta conserva autenticación y validación
de `Range`; ver [api-y-autenticacion.md](api-y-autenticacion.md).

La búsqueda automática tiene un presupuesto total de 60 segundos. El vencimiento cancela la
consulta que esté en curso y termina con un mensaje que permite elegir otro servidor o reintentar.
Cambiar de título, de proveedor o cerrar el reproductor también aborta la búsqueda actual. Una
selección manual conserva el timeout propio del proveedor.

## Recuperación

Si una fuente no inicia o falla durante la reproducción, se prueba otra fuente del mismo proveedor
conservando el minuto. Al agotarlas, Automático busca otro proveedor sin repetir los ya probados.
Una selección manual no cambia de proveedor por sí sola. Las reglas de orden de idioma y la
excepción de Bowler están en [fuentes.md](fuentes.md).

Sin progreso HTTP, el plazo inicial sigue siendo 15 segundos (8 en la capa directa). Sólo bytes
nuevos recibidos renuevan ese plazo, con un máximo absoluto de 45 segundos por capa hasta obtener
video. Eventos sin bytes, repetidos o de una carga vieja no lo renuevan. El límite evita descartar
una descarga pesada que avanza y evita una espera indefinida. Los errores explícitos permiten
cambiar antes; no se usa el plazo para descartar fuentes durante la búsqueda.

El selector **FrameXTV · original** es una preferencia local de cada navegador y dispositivo. Todas
las cuentas habilitadas pueden usarlo cuando su red permite el acceso directo al embed; retomar una
película o abrir un episodio conserva la elección. No se sincroniza con D1 ni afecta otras sesiones.

Al terminar un episodio de una serie en el reproductor propio, si la ficha confirma otro episodio
ya estrenado, **Seguir viendo** muestra esa serie con el siguiente episodio listo para empezar
desde cero. La tarjeta muestra su número y no una barra de progreso del capítulo anterior. La
elección se guarda y se sincroniza con la cuenta; al pulsarla se abre directamente ese episodio.
Si era el último disponible, la serie terminada no aparece como pendiente. Las películas
terminadas siguen fuera de **Seguir viendo**. Reproducir el episodio siguiente reemplaza el estado
«listo para empezar» por su progreso habitual; quitar la tarjeta la mantiene oculta.

HLS recibe `startPosition` al crearse, antes de cargar la lista. Reanudar o cambiar de capa/fuente
no requiere descargar un segmento inicial antes de buscar el minuto guardado. El ajuste posterior
en `loadedmetadata` se conserva para el reproductor nativo y para acotar la posición a la duración.

El último fallo de la sesión permanece en **Ajustes → Fuente**, aunque la recuperación ya haya
montado otra fuente. Informa etiqueta y calidad declarada, conexión intentada y motivo controlado
(rechazo HTTP, formato, decodificación o tiempo agotado), sin enlaces ni mensajes internos del
proveedor. También muestra la conexión actualmente montada, separada del último fallo. Los
fallos de red distinguen lista, segmento, clave o video cuando HLS identifica el recurso, y el
código HTTP o la falta de respuesta HTTP observable; no atribuyen el fallo a una política de red.
Iniciar otra reproducción borra ese detalle; no se persiste ni se sincroniza.

Todas las cuentas ven **Prueba de fuentes** debajo del reproductor
normal y antes de las sugerencias. El panel empieza plegado y se abre con su flecha, como
**Opciones de reproducción**. Usa el título y episodio abiertos; no pide el ID TMDB.
**Proveedor** y **Consulta** vuelven a buscar fuentes conservando el minuto. «Desde Frangaflix»
usa solo la respuesta de Pages; «Con respaldo del navegador» agrega el extractor, incluso si
Pages ya respondió. **Fuente** y **Conexión** muestran las opciones obtenidas, sin exponer URLs.
**Reproducir fuente y conexión** monta la selección en el reproductor normal, conserva el minuto
y deja las otras conexiones de la fuente como respaldo ante un fallo. El panel se oculta al
cerrar el reproductor. El laboratorio independiente conserva
su prueba de una sola conexión y su diagnóstico detallado.

Los subtítulos cargados en el reproductor propio distribuyen diálogos extensos en varias líneas
según el ancho del video y el tamaño de letra. Conservan los saltos originales y las marcas de
formato; en la posición inferior crecen hacia arriba para que no se corten en el borde.

## Huecos conocidos

La disponibilidad de proveedores externos no está garantizada. El límite evita una carga
indefinida, pero no convierte una fuente caída en una fuente reproducible. Cada segmento HLS que
pasa por las capas Frangaflix o FrameXTV consume una solicitud de Function y la verificación de
sesión correspondiente. El respaldo del navegador agrega transporte firmado para los CDNs conocidos mediante un lote
autenticado; fuera de esa lista conserva directa/FrameXTV. Ver fuentes.md.

## Seguir viendo

En reproducción directa se conserva el progreso anterior hasta recibir una posición positiva de la sesión activa. Las actualizaciones del video local durante una búsqueda o antes de empezar a reproducir no reemplazan la posición. Una duración transitoria de cero conserva la última duración válida. Se guarda el primer avance y cualquier cambio de estado de finalización de inmediato. Se considera completado el título cuando queda como máximo el 5 % de su duración y como máximo 30 segundos.

La fila muestra doce títulos recientes por tanda. «Ver más» agrega la tanda siguiente y enfoca la primera tarjeta nueva. Cada tarjeta de contenido en curso indica los minutos restantes o, si falta la duración, el punto de reanudación. El título emergente y el nombre accesible de la tarjeta incluyen la posición exacta en segundos.

## Historial de reproducción

Tu cuenta permite consultar las reproducciones nuevas por orden de inicio, con fecha y hora locales, título, temporada y episodio cuando corresponda. Visto usa el mismo umbral que Seguir viendo. Parcial identifica el resto. La consulta está paginada en grupos de 25 sesiones.

El primer avance válido registra la sesión. Las actualizaciones posteriores solo notifican su finalización. Al repetir el título desde otra sesión se genera una entrada nueva. El historial no reconstruye fechas anteriores a su activación ni almacena enlaces de reproducción. Los registros pendientes se guardan por cuenta en el navegador hasta un máximo de 200. Se reintenta al iniciar sesión, volver a estar en línea y abrir el historial. En modo local solo se conservan las últimas 200 sesiones en ese navegador.

## Controles visuales (FGX-129)

El fondo de carga se retira al iniciar el video. El indicador en segundos refleja la reserva continua desde la posición actual cuando hay espacio. Para la vista previa se conservan en memoria hasta 96 miniaturas por montaje, a lo sumo una por intervalo de diez segundos. Si no hay un cuadro a cinco segundos o menos se muestra la hora. No hay descargas ni saltos para crear miniaturas. Para dos a ocho pistas disponibles se ofrecen botones que delegan al selector original.

## Ayudas de reproducción (FGX-134)

La hora estimada de finalización considera la velocidad. El temporizador de ajustes pausa el video tras 15, 30, 45, 60 o 90 minutos. Se respetan marcas de capítulos o datos de intro y recap con inicio y fin en segundos validados. No se aplican saltos predeterminados. El porcentaje de serie y la acción de marcar temporada excluyen episodios con fecha futura.

### Ajustes web por serie (FGX-138)

El navegador recuerda hasta 100 elecciones manuales de proveedor por cuenta y serie, incluido Automático. Solo restaura proveedores disponibles. Para español latino se priorizan etiquetas latinoamericanas. El temporizador permite parar al final del video sin cambiar el avance automático permanente.

Con AIOStreams y LatinoBrid, la cabecera de 256 KiB permanece dentro del presupuesto de caché. Los saltos cercanos tienen una espera estimada por velocidad y tasa del archivo con máximo de cuatro segundos. Con ahorro de datos indicado por el navegador se limita el objetivo a 16 segundos y el adelanto de subtítulos a 12. Tras agotar la recuperación de lectura por 503 los dos intentos de reproducción esperan al menos cuatro y ocho segundos respectivamente, respetando las indicaciones de espera del servicio.

### Consumo en pausa (FGX-139)

El lector secuencial de TorBox suspende nuevas descargas en pausa y permite leer bloques disponibles. Un salto explícito o un cambio de pista puede requerir datos. Se omiten solicitudes en cola sin lectores vigentes. HLS.js pausa la carga de segmentos cuando expone los controles correspondientes. Las solicitudes iniciadas pueden terminar y el video nativo depende del navegador.

## FGX-140

El motor y la biblioteca HLS se cargan en paralelo al iniciar la primera reproducción. Si se cierra la ficha durante la carga, el título se descarta. El perfil equilibrado HLS usa información de conexión y memoria si existe. En ahorro de datos o equipos de hasta 4 GB limita el objetivo a 45 segundos. TorBox conserva su adaptación por rendimiento medido. La clasificación lee el historial una vez por lote.

## FGX-141

En web, al recibir la lista se excluyen conexiones vacías y respuestas identificadas como HTML o JSON. Se relegan fallos de los últimos diez minutos. No se descargan fragmentos de prueba para cada candidato.

Tras 45 segundos de reproducción estable o al finalizar, se recuerda en el navegador la última opción de la serie por cuenta y proveedor, hasta 100 combinaciones. Se usa el identificador opaco cuando está disponible y, entre episodios, se compara formato, resolución, códecs, edición e idiomas. En calidad automática se prioriza la coincidencia sin fallos recientes. El perfil de máxima calidad mantiene su orden. Un corte posterior rectifica la estadística.

Para TorBox se agrupan destinos durante 150 ms si esperar el llenado del búfer cercano costaría más de cuatro segundos según el caudal medido. HLS puede reanudar la carga a los cinco segundos de espera durante un salto. Se mantiene la posición de recuperación y se respetan los límites del servidor.

En Subtítulos, el reproductor advierte si las marcas de la pista activa quedan fuera del reloj por al menos 750 ms en cuatro muestras consecutivas. Esto no identifica el contenido hablado. El usuario puede marcar el inicio del diálogo, comprobar la frase más cercana en diez segundos y aplicar un cambio en pasos de medio segundo a la pista. Nada se ajusta sin confirmación.

## Maratón y descanso

El modo maratón activa el avance automático y reduce de diez a tres segundos la espera cancelable para el siguiente episodio confirmado. Al quitar el avance automático se desactiva maratón. En series, el temporizador permite detenerse después de dos o tres episodios contando el actual. Tiene prioridad sobre el avance automático. Los intervalos de intro y resumen en segundos pueden llegar como pares, objetos o marcas de capítulo. Solo aparece la acción durante un intervalo válido del video.

En Inicio, Sorprendeme abre una película aleatoria del catálogo filtrado y evita repetir la anterior cuando hay opciones. El calendario permite activar avisos del navegador por cuenta y dispositivo. Se comprueban al actualizar Inicio o Mi lista con la web abierta, para estrenos posteriores a la activación. No se envían títulos en los avisos ni se usa un servidor de notificaciones push.

Los controles web usan superficies oscuras, indicador de carga FX, barra ampliada al interactuar y paneles laterales en escritorio. El panel de subtítulos, audio y fuentes conserva los selectores y la lógica de reproducción existentes.

## Ajustes de escritorio (FGX-153)

El menú y sus categorías se alinean a la derecha de la barra de controles, con 12 px de separación vertical. Si falta altura, el panel permite desplazarse sin tapar la barra.

En la web, la barra, el selector de proveedor y los controles centrales comparten una superficie translúcida con contraste reforzado. Cuando el sistema reduce la transparencia o solicita más contraste se usa un fondo sólido.

En Ajustes del reproductor se puede elegir un episodio publicado de la serie actual y editar ocho atajos. Los idiomas se guardan por cuenta y serie en este navegador, hasta 100 series. Intro, resumen y créditos requieren marcas de tiempo válidas. Las miniaturas se limitan a cuadros ya reproducidos y se suspende el muestreo con la pestaña oculta.

## Minirreproductor con subtítulos (FGX-192)

El botón Imagen en imagen usa Document Picture-in-Picture cuando está disponible. La ventana conserva el video, las pistas y el estilo de subtítulos. Al salir se restauran los controles de Frangaflix. En navegadores sin esta API se conserva la ventana nativa, cuya compatibilidad con subtítulos depende del navegador.

## Cuota conjunta por cuenta (FGX-193)

Administración muestra el consumo de LatinoBrid y AIOStreams desde el día 1 a las 00 en Argentina. El administrador puede guardar un límite conjunto en GB decimales por cuenta. Si es positivo tiene prioridad sobre los dos límites individuales. Cero reactiva los valores individuales anteriores. Los límites de archivo, datos generales y sesiones son independientes.

El reproductor web suma bytes de rangos completos recibidos, incluidos los de precarga, y usa una estimación temporal cuando no dispone de esos contadores. El historial anterior conserva sus estimaciones. Los informes del cliente se envían al iniciar, cada 30 segundos de reproducción y al pausar o salir. Puede haber diferencias con la facturación del proveedor, por ejemplo por tráfico externo, reintentos, informes perdidos o datos en tránsito. No es un medidor de facturación. La consulta de fuentes verifica la cuota y el reproductor se pausa al recibir el rechazo del servidor.

### FGX-195

El modo ahorro prioriza fuentes pequeñas y limita la calidad adaptativa. La estimación de transferencia es orientativa. En series puede volverse al episodio anterior.

### FGX-198

Los controles web de series consultan /api/frame/chapters en paralelo. Ante ausencia de una marca local activa, IntroDB puede aportar resumen, intro o créditos. Solo se salta al pulsar el botón, con duración conocida. No se envían datos de cuenta o fuente a IntroDB. La consulta se cancela al desmontar los controles. Las ediciones pueden diferir y no hay cobertura garantizada.

### FGX-199

Las marcas locales del archivo mantienen prioridad. Los controles consultan una partición pública por IMDb de la colección de IntroDB, distribuida bajo ODbL. Si falta el episodio consultan la API. Ajustes muestra los intervalos disponibles de IntroDB. El reproductor no espera los tiempos ni salta automáticamente.

### FGX-200 y FGX-201

El botón de salto se alinea a la derecha, 12 px sobre la barra. Al ocultarse la barra, baja a la esquina con márgenes iguales. La línea inferior se consume durante cuatro segundos desde que aparece cada tramo, incluso con los controles visibles. Al agotarse, el botón blanco queda disponible solo al mostrar los controles. El movimiento del mouse no reinicia la cuenta ni adelanta el video.
Después de la cuenta, el botón se desvanece junto con la barra sin deslizarse hacia la esquina ni reiniciar la animación.
