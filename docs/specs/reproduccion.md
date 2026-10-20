# Reproducción y recuperación de fuentes

## Flujo

Al elegir una película o un episodio, el reproductor propio inicia la consulta de fuentes por
`/api/frame/api/stream`. Si no responde con fuentes en 800 ms, inicia también el extractor alternativo
del proveedor y usa la primera respuesta con fuentes utilizables para iniciar la reproducción. Si la
otra consulta también responde, sus fuentes se normalizan y agregan como alternativas durante la
misma sesión; no se guardan enlaces ni se espera su resultado para empezar. En
Automático prueba los proveedores ordenados por su historial local; Bowler queda fuera de ese modo
y solo se consulta por selección manual. Las fuentes obtenidas se ordenan y se prueban desde el
reproductor, sin preflight que descarte enlaces.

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

Si una fuente no entrega primeros datos de video en 15 segundos (8 en la capa directa), se prueba
la capa o la fuente siguiente. Los
errores explícitos de la fuente permiten cambiar antes; el plazo no se usa para descartar fuentes
durante la búsqueda.

El selector **FrameXTV · original** es una preferencia local de cada navegador y dispositivo. Todas
las cuentas habilitadas pueden usarlo cuando su red permite el acceso directo al embed; retomar una
película o abrir un episodio conserva la elección. No se sincroniza con D1 ni afecta otras sesiones.

El último fallo de la sesión permanece en **Ajustes → Fuente**, aunque la recuperación ya haya
montado otra fuente. Informa etiqueta y calidad declarada, conexión intentada y motivo controlado
(rechazo HTTP, formato, decodificación o tiempo agotado), sin enlaces ni mensajes internos del
proveedor. Iniciar otra reproducción borra ese detalle; no se persiste ni se sincroniza.

## Huecos conocidos

La disponibilidad de proveedores externos no está garantizada. El límite evita una carga
indefinida, pero no convierte una fuente caída en una fuente reproducible. Cada segmento HLS que
pasa por las capas Frangaflix o FrameXTV consume una solicitud de Function y la verificación de
sesión correspondiente. Los proveedores que el navegador extrae por su cuenta (Miner y Valkyrie
cuando la API tarda) no tienen capa Frangaflix: solo directa y FrameXTV.
