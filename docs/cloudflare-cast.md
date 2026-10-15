# Google Cast en Cloudflare Pages

El reproductor usa el receptor estándar `CC1AD845`. El SDK confirma la conexión con `requestSession()` y luego se obtiene la sesión con `getCurrentSession()`; la promesa de conexión no devuelve una sesión.

## Acceso de la TV

La TV no tiene la cookie del navegador. `POST /api/cast/prepare` requiere la sesión del usuario y genera un pase firmado de hasta seis horas. Para fuentes `/api/frame/media`, entrega una URL `/api/cast/media` que puede abrir el receptor. Las listas HLS, variantes, claves y segmentos reciben pases propios; se conservan los rangos y los parámetros del proxy del proveedor.

Los pases quedan limitados a su recurso y a una sesión activa. Se verifican con HMAC y el verificador privado de la cuenta; no contienen la cookie, contraseña ni su hash. Cerrar sesión, deshabilitar la cuenta o cambiar la contraseña revoca el acceso. No se necesitan migraciones ni secretos nuevos; se reutiliza el binding D1 `DB` ya configurado. El receptor usa CORS sin cookies. Cada solicitud autorizada verifica la sesión en D1.

Las fuentes HTTPS externas se envían directamente. Deben permitir acceso desde la TV y usar formatos/códecs compatibles. El sistema no convierte video ni elimina DRM.

## Controles y ajustes

- Pausa/reproducción, desplazamiento, volumen, silencio y progreso usan `RemotePlayerController`. La reproducción local queda pausada. El tiempo remoto alimenta el historial y el final de episodio.
- Cambiar de fuente conserva el minuto remoto. Al dejar de transmitir, el reproductor local queda pausado en ese minuto, listo para continuar.
- La velocidad se solicita al receptor; puede rechazarla según el formato/modelo.
- Audio: se ofrecen las pistas que el receptor expone, no los índices del decodificador local.
- Subtitle Cat y OpenSubtitles se convierten a WebVTT en `/api/cast/subtitle`, con pase de sesión, desfase y corrección de velocidad. Tamaño, color, fondo y sombra se envían al receptor. Cambiar versión o estilo recarga el medio conservando minuto y pausa.
- Los WebVTT HTTPS públicos del proveedor se pueden enviar sin conversión. Los archivos locales no están publicados para la TV; el reproductor lo indica.
- Calidad manual, perfil de búfer, brillo y posición de subtítulos dependen del decodificador/renderizador local y no se pueden trasladar al receptor estándar. Calidad y ajustes no aplicables se deshabilitan o se indican en el menú. La calidad en TV queda automática.

## Validación

`npm test` incluye receptor simulado, controles, progreso, subtítulos, audio, sesión SQL real, pases, rangos y listas HLS anidadas. Para confirmar compatibilidad física: transmitir una fuente, pausar/avanzar desde el teléfono, cambiar subtítulos y desconectar conservando el minuto. Las pruebas simuladas no confirman códecs ni acceso de red de un televisor concreto.
