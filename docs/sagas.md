# Sagas y universos en las fichas

`web/sagas.js` agrupa títulos por ID y tipo de TMDB. El proveedor actual de
`/api/frame/details` no devuelve colecciones oficiales, por lo que estas
agrupaciones se mantienen explícitamente; no se infieren por palabras del nombre.

Incluye Harry Potter (8 películas), las trilogías de El señor de los anillos y
El hobbit, Matrix, la saga Skywalker de Star Wars, John Wick, Volver al futuro y
Piratas del Caribe. La Tierra Media conecta las dos trilogías con Los anillos de
poder. No se presenta este listado como un catálogo completo de franquicias.

El orden es el de estreno, no la cronología de la historia. Las portadas y los
metadatos se consultan mediante las fichas existentes, con tres solicitudes a la
vez y caché en memoria. La pertenencia, el nombre y el año siguen disponibles si
falla una consulta. La sección no confirma disponibilidad de video ni reproduce
al abrir otra ficha. Los vistos usan el progreso y las marcas de la cuenta.

Para ampliar una saga, agregar sus IDs, títulos y fechas a `groups`; conservar
separados los IDs de películas y series y verificarlos contra el catálogo. No
hace falta migrar D1 ni configurar claves adicionales.
