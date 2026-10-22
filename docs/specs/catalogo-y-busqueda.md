# Catálogo y búsqueda

## Portada experimental

La rama `experimental/fgx-044-apariencia-catalogo` presenta un destacado seleccionable,
las selecciones públicas de Movy en su orden: Top 10, series actuales y próximas, tendencias
semanales, plataformas, recién añadidos y mejor valorados. El Top 10 usa los primeros diez
resultados del destacado; las tendencias alternan películas y series populares, y mejor
valorados alterna películas y series con mejor puntuación, manteniendo el orden de cada lista
y quitando duplicados por tipo e ID. Cuando responde Movy, estas selecciones no se mezclan
con las colecciones del catálogo alternativo.
Conserva Barlow Condensed para títulos y portadas, Inter para texto y JetBrains Mono para
etiquetas y metadatos. Los carruseles admiten desplazamiento táctil, botones anterior/siguiente,
teclado y foco visible. No hay rotación automática del destacado. Las entradas y el hover tienen
transiciones; `prefers-reduced-motion` las desactiva.

Las tarjetas usan las acciones habituales: abrir ficha y guardar/quitar de Mi lista, con marcador
rojo al estar guardadas. Guardar conserva el desplazamiento de cada carrusel y la plataforma
seleccionada. Las otras vistas siguen mostrando grillas, filtros y resultados de búsqueda.
Seguir viendo y los avisos agrupados de capítulos mantienen su comportamiento.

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

Las rutas pasan por la autenticación, método y origen de Frame. Cada fetch tiene un límite de
10 segundos combinado con la cancelación del llamador, redirecciones desactivadas y respuesta
acotada a 2 MB antes de parsear. Las imágenes solo se conservan si remiten a imágenes de TMDB;
se desenvuelve el proxy de imágenes de la referencia y se generan URLs directas a TMDB.

Cache API guarda durante 15 minutos solo metadatos públicos normalizados. Las respuestas al
navegador son privadas y no se cachean. No hay migraciones, variables nuevas ni cambios en D1.
La versión de caché v2 evita reutilizar respuestas de la portada anterior. Cada plataforma se consulta bajo demanda y se conserva en memoria. Ante una falla muestra un
reintento; una selección vacía se informa explícitamente. El catálogo inicial y el catálogo
habitual siguen disponibles si falla la carga de descubrimiento, que corre en paralelo.

Los nuevos títulos participan de identificación por ruta, sugerencias de búsqueda y filtros.
Las consultas y la reproducción continúan usando los contratos actuales del catálogo/reproductor.

## Huecos conocidos

La extracción de la portada depende del formato público de Movy. Si cambia, se conserva el
catálogo habitual. No se verificó desde este entorno la API de las otras plataformas: el proxy de
red responde CONNECT 403 para `db.wecollege.net`. El preview de Cloudflare debe comprobar ese
acceso; los estados y las carreras se cubrieron con respuestas simuladas.

En Chromium se comprobó la aplicación completa con metadatos reales previamente obtenidos y
sesión local simulada. Las imágenes y fuentes externas se bloquearon en esa prueba: se verificó
la familia CSS y la distribución, no la descarga visual de esos recursos desde producción.
