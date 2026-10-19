# Fuentes y prioridad de idioma

`src/client/features/player/sources.js` normaliza los enlaces y ordena las fuentes: primero inglés, después idioma sin
identificar y luego otros idiomas, usando calidad como segundo criterio. En general no descarga
ni comprueba un video antes de probarlo en el reproductor. La disponibilidad depende de terceros.

El navegador conserva sÃ³lo datos agregados locales de salud: Ã©xitos/fallos, demora de consulta,
cantidad de fuentes recibidas y calidad de experiencia por host y etiqueta. Esos datos no contienen
URLs, tokens ni cookies y se usan para ordenar los prÃ³ximos intentos automÃ¡ticos: una consulta que
respondiÃ³ rÃ¡pido obtiene una ventaja acotada, sin eliminar proveedores nuevos ni evitar que se
intenten las alternativas. El Ã©xito de reproducciÃ³n sigue teniendo mÃ¡s peso que una respuesta
rÃ¡pida que no llegÃ³ a iniciar video.

Cuando una consulta falla, el estado distingue entre demora, ausencia de fuentes y error de
consulta. Una vez elegida una fuente, el reproductor conserva su mensaje especÃ­fico si no recibe
los primeros datos y permite cambiar fuente o reintentar.

## Transporte multimedia

Los extractores usan el proxy público `https://api.framextv.tech/api/proxy` para los recursos que
requieren referente/origen. Mantienen esos parámetros al construir los enlaces; las pistas que
el proveedor entrega directamente conservan su contrato. Como la red del usuario bloquea ese
dominio, el reproductor convierte los enlaces del proxy en `/api/frame/media`; las referencias
HLS anidadas siguen el mismo transporte. No hay sondeos previos que descarten fuentes.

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
