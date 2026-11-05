# Arquitectura actual

FGX-023 agrega `/laboratorio/` con una entrada Vite separada
de la aplicación habitual. Su composición usa `createSources` sin historial ni métricas
persistentes y un reproductor de prueba sin cambios automáticos de fuente. El build valida
las dos páginas explícitas; cada una conserva una única entrada modular.
La inspección manual de formato usa su propia cancelación y mantiene el video y
la conexión activos; Detener o cambiar de consulta cancela ambas tareas (FGX-078).

## Carpetas

| Ruta                        | Contenido                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `src/client/main.js`        | Única entrada de navegador y composición explícita de funcionalidades                        |
| `src/client/core/`          | API, navegación, DOM, biblioteca, preferencias, identidad de medios y estado de reproducción |
| `src/client/features/`      | Catálogo, reproductor, subtítulos, Cast, series, cuentas, respaldos y modo TV                |
| `src/client/styles/`        | Secciones originales de CSS importadas en su orden de cascada                                |
| `src/server/index.js`       | App Hono y autenticación por familia de rutas                                                |
| `src/server/routes/`        | Frame, Cast, cuentas, OpenSubtitles y Subtitle Cat                                           |
| `src/server/lib/`           | Autenticación, administración, recuperación de proveedores y sanitización del progreso       |
| `public/`                   | Íconos, manifest, SW, catálogo inicial, headers y HLS con su licencia                        |
| `functions/api/[[path]].js` | Único adaptador de Cloudflare Pages mediante handle(app)                                     |
| `tests/`                    | Vitest client/server, DOM real y D1 de prueba con SQLite en memoria                          |
| `migrations/`               | Esquema D1: biblioteca, cuentas y ajuste global de FrameXTV (`0001` a `0003`)                |

`dist/` se genera con Vite y no se versiona. Cloudflare mantiene `npm run build:pages` y salida
`dist`. El plan canónico está en `docs/reestructuracion.md`.

## Frontend

Sin framework. Todos los módulos exportan factories; no publican objetos `window.Fx*` ni comparten
variables implícitas. `main.js` conecta sus APIs públicas, conservando el orden de inicialización
anterior. Los getters de dependencias resuelven referencias tardías entre reproductor, controles,
Cast y ajustes; cada instancia conserva su estado privado. No hay imports entre funcionalidades:
ESLint impide esas dependencias. Los submódulos propios se exportan desde el index de su feature.

`core/store` es la biblioteca canónica: lista, historial y vistos, con las mismas claves y
sincronización de cuenta. No concentra reproducción ni subtítulos. `core/router` mantiene
`/title/{tipo}/{id}` y `/watch/{id}/{temporada}/{episodio}`, el fallback de History para wrappers
rotos y la invalidación de búsquedas de ruta obsoletas. `core/environment` adapta únicamente APIs
del navegador; accede a almacenamiento y fetch de forma tardía, dentro del manejo de errores.

El catálogo separa estado, vistas y acciones. Series confirma temporadas y episodios; player
mantiene selección y recuperación de fuentes, con un límite total de 60 s en Automático o selección
manual para no dejar consultas bloqueadas. Automático consulta hasta tres proveedores en paralelo;
la API de Pages inicia primero y el extractor alternativo entra a los 800 ms si hace falta. El primer
resultado utilizable inicia la reproducción y las respuestas posteriores agregan alternativas sin
persistir sus enlaces. `player/health` conserva en local sólo métricas agregadas: los resultados de
reproducción ordenan fuentes y la demora de consultas con fuentes desempata proveedores sin reemplazar
su historial de éxito/fallo. Los enlaces del proxy de
FrameXTV y las referencias HLS pasan por `/api/frame/media`. Player también conserva controles,
ajustes y descargas. Subtitles conserva
ambos servicios, selección, sincronización y apariencia. Cast mantiene el SDK externo y el
contrato de pases firmados. El HLS vendorizado se carga antes de componer las features; el callback
público requerido por Google Cast delega en su instancia privada.

Las portadas de películas y series comparten con la ficha la acción de Mi lista;
sus marcadores reflejan la biblioteca en todas las tarjetas del mismo título y
respetan el estado de la sesión, usando la sincronización existente.

Las fichas añaden un panorama decorativo con degradado desde `media.backdrop`, sin
consultas nuevas de metadatos y conservando el póster vertical. Un ResizeObserver del resumen
extiende su fondo hasta Mi lista sin cambiar el espacio de la cabecera. El tipo acompaña la
puntuación y el regreso usa una flecha circular con etiqueta accesible. Fallar o carecer de
imagen mantiene la presentación habitual; no se muestra durante la reproducción.
`catalog/episode-browser.js` presenta los episodios confirmados que conserva Details, con caja
vertical o tarjetas horizontales y estado de vista/búsqueda/orden de la página. `episode-query.js`
filtra todas las temporadas y ordena una copia por fecha; nunca cambia los datos de Metadata
que determinan la siguiente reproducción. Conserva paginado de 24, selección, vistos y futuros.
Las fichas muestran reparto y sugerencias sin esperar episodios. Series consulta
Cinemeta y TVmaze en paralelo con IMDb conocido; la identificación por candidatas
continúa al confirmar el ID TMDB y cancela las restantes. La identificación de
subtítulos comparte esa salida temprana. Ver `docs/specs/series-y-fichas.md`.
Los avisos recientes se agrupan por serie y temporada en un desplegable con contador
de avisos/capítulos y descartes en localStorage por usuario/episodio; no cambian vistos ni progreso
y se pueden restaurar desde la misma sección.

CSS separado en secciones por funcionalidad, con orden explícito en `styles/index.css`. Se verificó
que selectores, declaraciones y valores conservan la misma secuencia que antes del traslado.

## Backend y persistencia

Hono monta las mismas rutas y delega en handlers que reciben Request y devuelven Response.
Las rutas de proveedores siguen exigiendo cookie con cuentas activadas; Cast usa pases firmados
para que la TV no necesite esa cookie. OPTIONS, HEAD, Range y CORS mantienen sus contratos.
Ver `docs/specs/api-y-autenticacion.md`.

Se conservan cookie, D1, claves de localStorage, sincronización multiusuario y progreso con
proveedor y subtítulos. `app_settings` guarda el interruptor global de respaldo FrameXTV, sólo
modificable por administradores; su caché de 30 s evita una lectura D1 por segmento. No se guardan
enlaces temporales en la biblioteca. Las fuentes no se descartan por preflight; Bowler sigue siendo
manual y admite solo inglés/español identificados.

## Desarrollo y validación

Desde FGX-036, `env.preview` comparte el binding `frangaflix-users` y los
administradores de producción por pedido del usuario. Sólo afecta a despliegues
nuevos que incorporen esa configuración; los tests locales conservan sus bases de prueba.

`npm ci` instala las dependencias fijadas. `npm run check` ejecuta formato, lint, tests, build y
validate; `npm run build:pages` delega en ese mismo comando. Para servir la salida compilada:
`npx wrangler@4.151.0 pages dev dist`, con D1 local y sus migraciones; no usar D1 de producción
para pruebas de escritura. `wrangler.jsonc` declara `ACCOUNTS_ENABLED=true` y los administradores
`fran,frangallardo,franlopez`; esas declaraciones no confirman migraciones ni cuentas remotas.

Node 22: formato, lint, Vitest, build y validate forman el bloqueo de publicación. Frontend tiene
no-undef activo y límites entre features. Vitest importa módulos directamente: no usa VM ni clases
DOM hechas a mano; happy-dom interpreta el HTML real. Se simulan solo APIs externas, multimedia,
geometría y fallos de almacenamiento necesarios para casos deterministas.

La validación registrada de v1.7.0 tiene 330 pruebas en 69 archivos (FGX-068, 23/10/2026).
Cubre, entre otros,
cuentas y ajuste administrativo, transporte directo/firmado/FrameXTV, consultas concurrentes,
alternativas tardías y telemetría local de fuentes. Las pruebas de campo con proveedores reales y
Cast físico siguen fuera de la suite automatizada.
Las 895 llamadas heredadas a assert se conservaron. Build verifica entrada modular única,
manifest de chunks, archivos públicos byte por byte y referencias HTML/CSS. Los recorridos locales
usan D1 aislada y Chromium a 1280/375 px, con medios de prueba; no acreditan Cast físico ni
proveedores reales. CI y despliegue remotos se comprueban por separado.

Descargas: player/hls-download prepara HLS VOD sin cifrar, con audio integrado, y ensambla MP4
fragmentado o TS en el dispositivo. downloads ofrece guardar, progreso y cancelar, con salida
progresiva a archivo o Blob hasta 256 MiB. Los cues activos se exportan a VTT separado. No hay
backend de conversión ni almacenamiento; ver docs/specs/descargas.md.

Los extractores forman enlaces a api.framextv.tech/api/proxy. El navegador los convierte a
`/api/frame/media`, incluidas las referencias HLS, para evitar el bloqueo de ese dominio. Cada
segmento transportado así cuenta como Function de Pages y verifica la sesión; Cast conserva su
puente firmado y la compatibilidad con el worker anterior.

La prioridad declarada de fuentes reconoce 2K/QHD, 4K/UHD y dimensiones explícitas, sin confundir
la calidad concreta con el nombre comercial del servidor. No acredita resolución efectiva.
El extractor de Miner/Valkyrie entrega la primera ciudad con fuentes y publica las restantes de
forma incremental. Sources cancela proveedores perdedores sin agotarlos, y publica alternativas y
subtítulos sólo para la búsqueda vigente. El player reutiliza la conexión que reprodujo para el
mismo proveedor/origen durante la sesión. Bytes nuevos renuevan el plazo inicial de 8/15 s, hasta
un máximo de 45 s por capa; no cambia el límite de consulta de 60 s.

Backrooms: el handler de Pages entregó y permitió decodificar un cuadro 3840×2080 H.264/AAC. El
primer segmento tenía 12,5 MB: medido entre 4,84 y 8,58 s, además de lista e inicialización. No se
probó la reproducción completa en el navegador del usuario. Esa medición histórica no confirma
el estado actual de D1 de producción.
El respaldo usa el valor predeterminado activado cuando falta `app_settings`.

En Máxima calidad, player puede mejorar una fuente al llegar otra superior durante la misma
búsqueda/proveedor, conservando minuto y respaldo reproducido. No interrumpe fuente manual,
pausa ni Cast; otros perfiles conservan la reproducción y sólo agregan alternativas.

FGX-020: src/shared/provider-extractors.js contiene los protocolos puros compartidos; el wrapper
client/player usa browserEnvironment y el servidor usa una capa de red con orígenes/rutas fijos,
redirecciones desactivadas, límites y cancelación. Pages recupera Miner/Valkyrie/Barbarian a los
800 ms si la API tarda; las fuentes pasan por streamPayload y reciben signedUrl de la sesión.
Para esos proveedores el navegador espera Pages antes de usar el extractor externo como último
respaldo. No se cambia autenticación, transporte de Cast, D1 ni solicitudes por segmento.

FGX-021: las fuentes envueltas con pase propio usan Pages firmado primero, conservando
directa/FrameXTV como respaldos y la prioridad directa explícita o aprendida por reproducción.
HLS recibe el minuto en startPosition desde su construcción para evitar descargar el inicio al
reanudar. El diagnóstico distingue conexión activa y último fallo con recurso/HTTP controlados.

El extractor del navegador también puede obtener signedUrl mediante POST /api/frame/attach:
Hono valida la sesión, el handler exige origen propio y JSON acotado, y provider-media compartido
admite sólo HLS de CDNs conocidos con encabezados fijos. No hay fetch durante la firma. Las
ciudades tardías pasan por el mismo mecanismo; un error conserva todas las fuentes y capas.

passSigner comparte la promesa de HMAC pendiente al reescribir listas largas en paralelo,
con caché sólo dentro del request y separada por origen, encabezados y vencimiento.

## Portada experimental

FGX-044 compone `catalog/discovery.js` dentro del catálogo: destacados y carruseles reutilizan
las tarjetas y acciones existentes. `server/lib/discovery.js` sirve metadatos públicos
normalizados mediante Frame, con límites de respuesta y caché pública interna. Los datos
adicionales participan de rutas, filtros y sugerencias. Sin dependencias nuevas, D1 ni cambios
al transporte multimedia. El CSS de descubrimiento es el último de la cascada.

FGX-045 completa las selecciones públicas de la portada: próximas series, recién añadidos y
listas alternadas de películas/series para tendencias y mejor valorados. Cuando Movy responde,
no se mezclan colecciones del respaldo. Se mantienen plataformas bajo demanda y tipografías.

FGX-046 comparte el protocolo de descubrimiento en `src/shared/discovery-catalog.js`.
`core/api.js` recupera exclusivamente consultas 502 de plataformas conocidas mediante la API
pública desde el navegador, con CORS y sin credenciales. Cache API es opcional y los fallos de
ambos transportes conservan códigos seguros para diagnóstico.

FGX-049 agrega `catalog/for-you.js`, un ranking puro de candidatos ya cargados, con señales de
`core/store` y géneros del catálogo/caché de metadatos. `catalog/discovery.js` lo presenta antes
del Top 10, reutilizando las tarjetas y controles existentes; no incluye próximas series.
La biblioteca conserva su persistencia y sincronización habituales: el ranking no hace red ni
escribe datos nuevos. `catalog/view.js` restituye el foco al retirar una sugerencia guardada.
El protocolo compartido conserva nombres e IDs conocidos de género TMDB como etiquetas;
la caché pública interna de descubrimiento usa v4. Las reglas y límites están en
`docs/specs/catalogo-y-busqueda.md`, sección «Para ti».

FGX-051 separa el destacado en `catalog/hero-carousel.js`: dos fondos transitorios con Web
Animations API, navegación estable y temporizador único de siete segundos. Observa visibilidad,
foco y movimiento reducido; no consulta nuevos metadatos ni guarda preferencias de cuenta.
`discovery.js` conserva sus puertos heredados al componerlo; las imágenes usan la caché habitual.
`catalog/header.js` transforma la navegación flotante en el formulario existente desde la lupa,
con Web Animations API, cancelación por generación y fallback sin movimiento. Inhabilita los
controles tapados con inert y los restaura al cerrar; Suggestions alinea su panel con el campo. Recibe
Suggestions como puerto y se compone en main; Suggestions notifica la elección de un título
para cerrar el formulario. `31-floating-header.css` fija marca/navegación sin franja opaca,
reserva espacio en vistas normales y deja los panoramas de Inicio/ficha detrás del header.
Cuenta monta su botón dentro de `.header-controls`, conservando su propio menú y permisos.
Hasta 760 px, fuera de modo TV, ese grupo es una barra inferior compartida. La señal CSS
`--mobile-dock-active` coordina header, Suggestions y cuenta; VisualViewport ajusta la posición
ante el teclado. Header solicita `Suggestions.reposition()` tras mover la barra; cuenta coloca
su menú arriba y mide de nuevo tras cambios del viewport. Tablet/escritorio/TV siguen arriba.
En escritorio el destacado toma 54svh como referencia, acotada entre 380 y 680 px;
el contenido puede ampliarlo. La composición de celular conserva su altura.

Las recomendaciones usan las mismas tarjetas verticales y los pósters originales de
`catalog/view.js` (FGX-054). El CSS calcula su ancho sobre cada carrusel y mantiene Inicio
sin máximo de ancho. No existe variante panorámica de tarjeta; los backdrops se usan en el
destacado. Seguir viendo y las grillas conservan su comportamiento.

FGX-056 sirve logos de identificación locales desde `public/platforms/`, con procedencia y
licencia del proyecto de origen. El selector de `catalog/discovery.js` conserva los botones
nativos, nombres accesibles y texto de recuperación; no depende de un CDN de logos.

La sección Anime se compone mediante `catalog/anime.js`: carga bajo demanda independiente
de home y estados de carga/error/reintento. Usa `discovery?category=anime` para series y películas
de animación japonesa con IDs TMDB nativos; `shared/discovery-catalog.js` fija las dos URLs y
normaliza sus metadatos. Comparte caché, autenticación y respaldo público de plataformas.

## Nuve+

El laboratorio carga el catálogo protegido antes de crear sus opciones. Su
inspección manual de formato limita la lectura a 4096 bytes y omite URLs del
informe; no forma parte del resolutor ni de la reproducción habitual. Conserva
IMDb opcional e identificación por el contrato de OpenSubtitles (FGX-077).

`server/lib/nuve-sources.js` implementa el protocolo Stremio con el secreto
`NUVE_MANIFEST_URL`. `frameRoute` atiende `provider=nuve` antes de consultar FrameXTV,
conservando autenticación, origen y transporte firmado. El catálogo agrega Nuve+
sólo con configuración válida y conserva proveedores propios si falla FrameXTV.
`player/sources.js` consulta exclusivamente Pages para Nuve+ y recibe desde main
la identificación existente de IMDb como contrato explícito. Los mensajes de error
permitidos viven en `shared/nuve-status.js`. No hay migración ni dependencias nuevas.
El protocolo está cubierto con fixtures sintéticos; la validación con cuenta real
sigue pendiente. Ver `docs/specs/fuentes.md` y FGX-076.

Los pases exactos de Nuve+ permiten tres redirecciones validadas. La entrega binaria
sin compresión usa `server/lib/nuve-media-body.js`: rangos conocidos de hasta 64 KiB
materializados y archivos mayores por streaming con FixedLengthStream y cancelación.
El plazo de inicio no aborta la descarga ya iniciada. La inspección manual interna
compara metadatos sin exponer bytes ni URLs. Ver FGX-078 y la spec de API.

## Movy nativo

`player/sources.js` ubica Movy después de Miner en el orden base de proveedores y permite
hasta tres consultas concurrentes. `src/shared/provider-extractors.js` delega su protocolo
a `src/shared/movy-sources.js` y comparte la decodificación de `movy-codec.js` entre cliente
y servidor. Pages se consulta primero; el navegador conserva un respaldo si no obtiene fuentes.
Los CDNs HLS conocidos de Movy usan el transporte firmado cuando está disponible.
Los diagnósticos normalizan sus estados con `src/shared/movy-status.js`.

En previews con recuperación remota habilitada, Movy observa la renovación de seed de
la página original. Pages reutiliza durante 60 s las fuentes sin firmas en una caché
con nombre propio, separada del CDN público y por origen/id; frameRoute firma después
para cada sesión. El cliente agrupa consultas pendientes por instancia y conserva la
cancelación independiente. No agrega D1 ni llamadas por segmento. Límites y alcance
de la caché: `docs/specs/fuentes.md`.
