# Fuentes y prioridad de idioma

`src/client/features/player/sources.js` normaliza los enlaces y ordena las fuentes: primero inglés, después idioma sin
identificar y luego otros idiomas, usando calidad como segundo criterio. En general no descarga
ni comprueba un video antes de probarlo en el reproductor. La disponibilidad depende de terceros.

El navegador conserva únicamente métricas agregadas locales de los proveedores que sí entregaron
fuentes: demora de consulta, cantidad de fuentes y cantidad de muestras. No incluye URLs, tokens
ni cookies. En Automático esa demora aporta una preferencia pequeña para el siguiente intento,
pero los éxitos, fallos recientes y el orden de respaldo conservan más peso: nunca se descarta un
proveedor ni se premia una respuesta rápida que no entregó fuentes.

Dentro de cada grupo de idioma, primero van las fuentes que se pueden ver directo (`skipProxy`
o servidores que FrameXTV también reproduce directo: `cheaptruckrepairs.cc`,
`solarpanelcleaning.cc`) y después la calidad. El idioma sigue siendo el primer criterio.

## Transporte multimedia

Cada fuente conserva su `url` canónica, que es `/api/frame/media` cuando el proveedor la entrega
envuelta en `https://api.framextv.tech/api/proxy`. Además arma `transports`, en orden de prueba:

- `direct`: la URL del servidor del video, sacada del parámetro `url` del proxy o de `directUrl`.
- `signed`: `signedUrl`, solo si apunta a `/api/frame/direct` del mismo origen.
- `frame`: la `url` canónica, solo si FrameXTV está activado.

`/api/frame/stream` agrega `directUrl`, `signedUrl` (con sesión) y `transport.frameProxy` a cada
respuesta. La sesión también informa `settings.frameProxy`. El navegador nunca contacta dominios
de FrameXTV. No hay sondeos previos que descarten fuentes: cambiar de capa es el respaldo ante un
fallo real de reproducción.

Cast autoriza también ese proxy y mantiene un puente firmado como alternativa; las descargas
resuelven variantes y segmentos a través del mismo transporte. Un enlace extraído no garantiza
que el servidor entregue el video: puede responder 403, 404 o límites temporales.

## Excepción de Bowler

Bowler solo participa por elección manual. Por pedido del usuario, sus fuentes deben estar
identificadas como inglés o español: se descartan otros idiomas y los no identificados. Se leen
los campos explícitos de idioma y, si faltan, las etiquetas de calidad/nombre del proveedor.
El filtro no garantiza audio latino cuando el proveedor solo declara español.

Esta excepción no cambia la política de los demás proveedores. No reintroducir la política de
audio original que fue revertida ni los comprobadores previos antiguos. Las pruebas vigentes están
en `tests/sources.test.mjs`; los casos vigentes de los tres tests históricos de audio/proveedores se migraron en FGX-001.
Los casos de políticas retiradas no se reactivaron.

## Huecos conocidos

Un proveedor puede devolver un video incorrecto o un idioma mal etiquetado. No se realiza validación
visual del contenido. Ver también [recuperación](../provider-recovery.md).
