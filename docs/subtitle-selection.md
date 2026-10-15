# Selección de subtítulos

La búsqueda manual reúne las versiones sin cambiar el subtítulo activo. El selector las ordena usando la información disponible del video y muestra «Mejor coincidencia», «Coincidencia aproximada» o «Posible versión distinta». Se puede elegir manualmente una versión aunque los controles detecten diferencias.

La carga automática espera los metadatos del video. Compara hasta cuatro candidatos por intento, con dos descargas simultáneas y un máximo de diez segundos por descarga. Las descargas ya analizadas se conservan en memoria mientras se reproduce el título. Cancelar o elegir una versión manualmente impide que una comparación pendiente reemplace esa elección.

Se consideran idioma, edición conocida, nombre/grupo de lanzamiento y FPS cuando existen datos de ambos lados. Español latino tiene preferencia entre opciones comparables; una incompatibilidad clara de edición o duración pesa más. OpenSubtitles conserva el nombre de archivo y los FPS de su respuesta. Los nombres de las fuentes se extraen sin guardar URLs temporales ni tokens.

Antes de aplicar automáticamente un archivo se analizan sus tiempos originales:

- Otro episodio o una edición explícitamente distinta se excluyen de la selección automática.
- Si el último tiempo supera la duración real por más de 30 segundos o un 2 %, se considera incompatible.
- En videos de al menos diez minutos, un archivo con 40 o más entradas que termina antes del 55 % del video se considera posiblemente incompleto.
- Los créditos y un final sin diálogo no se penalizan por no llegar al último segundo. Un archivo con pocas entradas tampoco se rechaza únicamente por terminar antes.

La duración sola no prueba sincronización, y los umbrales son heurísticos. No se hace reconocimiento del audio ni alineación de diálogos. Los FPS diferentes reducen la prioridad, pero no causan un cambio de velocidad automático. No se inventan FPS ni duraciones ausentes. Los controles no garantizan que desaparezcan todos los desfases; conservan los ajustes manuales existentes.
