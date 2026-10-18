# Google Cast en Cloudflare Pages

El reproductor usa el receptor estándar `CC1AD845`. El SDK confirma la conexión con `requestSession()` y luego se obtiene la sesión con `getCurrentSession()`; la promesa de conexión no devuelve una sesión.

## Acceso de la TV

La TV no tiene la cookie del navegador. `POST /api/cast/prepare` requiere la sesión del usuario y genera un pase firmado de hasta seis horas. Para fuentes `/api/frame/media` y de los proxies `api.framextv.tech/api/proxy` y `spatula.hybrows.workers.dev/`, entrega una URL `/api/cast/media` que puede abrir el receptor con CORS. Si además devuelve
un enlace público validado del proxy externo, el emisor intenta primero ese enlace; el puente
firmado queda como alternativa. Las fuentes internas nunca se convierten a entrega sin pase. Otros destinos externos conservan su entrega directa. Las listas HLS, variantes, claves y segmentos reciben pases propios; se conservan los rangos y los parámetros del proxy del proveedor.

Los pases quedan limitados a su recurso y a una sesión activa. Se verifican con HMAC y el verificador privado de la cuenta; no contienen la cookie, contraseña ni su hash. Cerrar sesión, deshabilitar la cuenta o cambiar la contraseña revoca el acceso. No se necesitan migraciones ni secretos nuevos; se reutiliza el binding D1 `DB` ya configurado. El receptor usa CORS sin cookies. Cada solicitud autorizada verifica la sesión en D1.

Las fuentes HTTPS externas se envían directamente. Deben permitir acceso desde la TV y usar formatos/códecs compatibles. El sistema no convierte video ni elimina DRM.

## Controles y ajustes

- Pausa/reproducción, desplazamiento, volumen, silencio y progreso usan `RemotePlayerController`. La reproducción local queda pausada. El tiempo remoto alimenta el historial y el final de episodio.
- Cambiar de fuente conserva el minuto remoto. Al dejar de transmitir, el reproductor local queda pausado en ese minuto, listo para continuar.
- La velocidad se solicita al receptor; puede rechazarla según el formato/modelo.
- Audio: se ofrecen las pistas que el receptor expone, no los índices del decodificador local.
- Subtitle Cat, OpenSubtitles y los subtítulos HTTPS del proveedor se convierten a WebVTT en `/api/cast/subtitle`, con pase de sesión, desfase y corrección de velocidad. Tamaño, color, fondo y sombra se envían al receptor. Cambiar versión o estilo recarga el medio conservando minuto y pausa.
- Los WebVTT HTTPS públicos del proveedor se pueden enviar sin conversión. Los archivos locales no están publicados para la TV; el reproductor lo indica.
- Calidad manual, perfil de búfer, brillo y posición de subtítulos dependen del decodificador/renderizador local y no se pueden trasladar al receptor estándar. Calidad y ajustes no aplicables se deshabilitan o se indican en el menú. La calidad en TV queda automática.

## Validación

`npm test` incluye receptor simulado, controles, progreso, subtítulos, audio, sesión SQL real, pases, rangos y listas HLS anidadas. Para confirmar compatibilidad física: transmitir una fuente, pausar/avanzar desde el teléfono, cambiar subtítulos y desconectar conservando el minuto. Las pruebas simuladas no confirman códecs ni acceso de red de un televisor concreto.

## Correcciones de compatibilidad

- Las fuentes del proxy externo se consultan únicamente mediante ese origen fijo, sin cookies del navegador y sin seguir redirecciones. Los pases firmados siguen vinculados a la sesión del usuario y se revocan al cerrar sesión.
- Las listas HLS del proxy externo resuelven las rutas relativas contra la URL multimedia original, mantienen el referente del proveedor y firman variantes, claves, mapas de inicialización y segmentos. Se reconocen listas `.m3u8` aunque lleguen como `application/octet-stream`.
- Los subtítulos HTTPS del proveedor quedan vinculados al pase firmado en la preparación de Cast. Se convierten de SRT/VTT a WebVTT con desfase y velocidad; el receptor recibe códigos de idioma y colores RGBA compatibles. Cambiar la URL de la pista obliga a preparar una nueva autorización.
- Los archivos locales `blob:` siguen sin poder enviarse al receptor estándar: no existe un almacenamiento remoto para esos archivos.
- Headhunter conserva la información de códec que entrega el proveedor para que la recuperación pueda priorizar opciones compatibles.
- Las pruebas locales cubren el transporte y la conversión con respuestas simuladas. No hay un Chromecast/Mi Box conectado a este entorno: estos cambios no equivalen a una comprobación de reproducción física. El códec, los límites del proveedor y la disponibilidad del enlace pueden seguir impidiendo algunos títulos.

Si el transporte público del proxy es rechazado o la sesión de video no inicia, se conserva un
único reintento por el puente firmado antes de agotar la fuente. No se alterna indefinidamente
entre ambos. Un cambio de subtítulos o renovación de pase mantiene el transporte que funcionó,
la posición y la pausa. El diagnóstico cast-3 identifica la ruta efectiva y si se intentó la alternativa,
sin enlaces ni tickets.

## Sesión abierta sin video

El estado de conexión se comprueba con la sesión de CAF: `RemotePlayer.isConnected` puede actualizarse después de que se abra la sesión. La reproducción solo se considera asociada al envío actual si el receptor ofrece su identificador de contenido. Una pausa inesperada no cancela el límite de espera de un envío que solicitó reproducción automática.

El panel de Cast incluye **Copiar diagnóstico**. Copia únicamente estados de conexión/carga, proveedor, formato/códec y ruta de transporte; excluye enlaces, pases firmados y datos de cuenta. Si el portapapeles no está disponible, muestra el mismo texto en el estado del reproductor. Esta información permite investigar el Mi Box sin pedir cookies ni enlaces temporales.

## Caso Backrooms / Miner sin sesión de video

El diagnóstico reportado mostró sesión Cast conectada, envío aceptado y receptor `IDLE` sin sesión multimedia, con subtítulos activos. Se añadió un reintento acotado del mismo video sin subtítulos también cuando el envío es aceptado pero nunca inicia; antes ese intento solo ocurría ante rechazo explícito. Los cambios de ajustes durante la espera conservan el minuto y la intención de reproducción, en vez de copiar los valores vacíos del receptor. El diagnóstico incluye los segundos transcurridos.

La lista de Miner consultada para Backrooms (TMDB 1083381) respondió HTTP 200; su inicialización MP4 respondió HTTP 206 y contenía H.264/AAC. No se descargó la película ni se verificó reproducción en un televisor físico.

Las listas externas largas ahora reutilizan pases firmados por directorio en vez de calcular una firma por segmento. Cada pase fija el origen, directorio, proxy, referente y sesión; los recursos relativos no pueden salir del directorio ni cambiar de origen. Se admiten hasta 32 grupos por lista. La prueba local de la lista observada redujo 1.106 firmas a una; esta optimización no constituye evidencia de que Cloudflare estuviera rechazando esa lista.

## Verificación de FGX-008

Se comparó el envío público de la referencia indicada por el usuario: conserva el enlace del proxy
workers.dev al cargar Cast. Frangaflix evita ahora agregar inicialmente su segundo puente para
esas fuentes ya públicas. No cambia formatos, códecs, autorización interna, CORS ni D1.

El extractor de Miner devolvió fuentes de Backrooms 1083381 y la lista consultada respondió 200,
con Access-Control-Allow-Origin: \* para el origen del receptor,
con EXT-X-MAP y sin lista maestra. La API alternativa encontró un límite temporal del proveedor;
esto no permite atribuir todos los fallos a Cast ni asegura disponibilidad permanente.

62 pruebas completas en verde. Cuatro casos nuevos detectaron sus regresiones por mutación y
se restauraron. Chromium a 1280/375 px verificó carga directa al SDK simulado, pausa, avance y
desconexión en el minuto remoto desde el HUD real. La reproducción física en Mi Box y el
despliegue remoto requieren verificación independiente.
