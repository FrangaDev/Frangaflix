# Catálogos públicos

En Tu cuenta → Administración → Catálogos y destacados, el administrador elige y ordena las filas de películas y series populares, nuevas y destacadas. Los cambios se guardan en app_settings por entorno. La portada se actualiza al guardar y el resto de usuarios recibe el orden al recargar. Desmarcar todo desactiva las listas.

Se habilitan las dos listas populares inicialmente. Los tipos y rutas corresponden al [manifiesto público de Cinemeta](https://v3-cinemeta.strem.io/manifest.json). El servidor solo admite identificadores predefinidos y el CDN del complemento. No se requieren claves de terceros. No se garantiza disponibilidad ilimitada.

Las filas se cargan de a dos, con hasta 12 títulos por fila y tres consultas simultáneas de fichas por fila. Se descartan títulos sin identificador TMDB verificable. Las filas públicas se reutilizan en la caché local del centro de datos de Pages durante tres horas o cinco minutos si hay menos de seis títulos. Los datos personales no se incluyen.

El buscador usa las listas populares habilitadas como respaldo de la primera página si la consulta habitual falla o no da resultados. Se conservan el catálogo previo, las fuentes de reproducción y el historial. Los títulos y las sinopsis de Cinemeta pueden estar en inglés.

El selector Destacados del inicio es global por entorno. Automático conserva cinco tendencias. El Top 10 semanal de películas usa trending/movie/week. El Top 10 general sigue la fila de tendencias de descubrimiento. Se pueden elegir también colecciones del inicio, plataformas y listas de Cinemeta aunque su fila esté oculta. La selección del carrusel no activa la fila ni su búsqueda. Se toman hasta diez títulos visibles con fondo, en orden de catálogo. Si una selección manual no aporta títulos elegibles, el carrusel permanece oculto. Las configuraciones anteriores mantienen sus filas.

Al guardar, las otras pestañas del mismo origen vuelven a consultar la configuración. El carrusel indica la colección efectiva y empieza en su primer título al cambiar de lista. Al recargar se espera la selección guardada. Solo Automático usa tendencias como respaldo.
