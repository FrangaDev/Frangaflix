# Reproducción y recuperación de fuentes

## Flujo

Al elegir una película o un episodio, el reproductor propio consulta las fuentes de cada
proveedor por `/api/frame/api/stream`. Si no responde con fuentes en 800 ms, inicia también el
extractor alternativo de ese proveedor y usa la primera respuesta utilizable; cancela la otra.

Automático consulta hasta 3 proveedores a la vez, en el orden de su historial local, y usa el
primero que devuelve fuentes; cancela los demás sin contarlos como fallidos. Un proveedor que
falla deja su lugar al siguiente de la lista y nunca se consulta dos veces en la misma búsqueda.
Bowler queda fuera de Automático y solo se consulta por selección manual. Las fuentes se ordenan y
se prueban desde el reproductor, sin preflight que descarte enlaces.

Automático y la selección manual tienen el mismo techo de 60 segundos. El vencimiento cancela las
consultas en curso y termina con un mensaje que permite elegir otro servidor o reintentar.
Cambiar de título, de proveedor o cerrar el reproductor también aborta la búsqueda actual.

## Transporte del video

Cada fuente tiene hasta tres capas, que se prueban en orden; ver [fuentes.md](fuentes.md):

1. **Directa:** el navegador pide el video al servidor que lo aloja. No consume Functions ni D1.
2. **Frangaflix:** `/api/frame/direct` pide el recurso al servidor del video con el `Referer` y el
   `Origin` que exige, sin pasar por FrameXTV.
3. **FrameXTV:** `/api/frame/media`, que reenvía al proxy de FrameXTV. Un administrador puede
   desactivarla para todas las cuentas.

En la capa directa, hls.js no reintenta un rechazo del manifiesto, solo reintenta una vez un
segmento y la fuente tiene 8 segundos para entregar datos. Un error fatal de red, un 401/403/404/410
o el plazo pasan a la capa siguiente de la **misma** fuente en el mismo minuto. Recién agotadas sus
capas se prueba otra fuente. Una fuente sin capas disponibles cede su lugar con un motivo visible.
Cast y las descargas siguen usando la URL `/api/frame/media` de la fuente.

## Recuperación

Si una fuente no inicia o falla durante la reproducción, se prueba otra fuente del mismo proveedor
conservando el minuto. Al agotarlas, Automático busca otro proveedor sin repetir los ya probados.
Una selección manual no cambia de proveedor por sí sola. Las reglas de orden de idioma y la
excepción de Bowler están en [fuentes.md](fuentes.md).

Si una fuente no entrega primeros datos de video en 15 segundos (8 en la capa directa), se prueba
la capa o la fuente siguiente. Los
errores explícitos de la fuente permiten cambiar antes; el plazo no se usa para descartar fuentes
durante la búsqueda.

## Huecos conocidos

La disponibilidad de proveedores externos no está garantizada. El límite evita una carga
indefinida, pero no convierte una fuente caída en una fuente reproducible. Cada segmento HLS que
pasa por las capas Frangaflix o FrameXTV consume una solicitud de Function y la verificación de
sesión correspondiente. Los proveedores que el navegador extrae por su cuenta (Miner y Valkyrie
cuando la API tarda) no tienen capa Frangaflix: solo directa y FrameXTV.
