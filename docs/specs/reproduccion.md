# Reproducción y recuperación de fuentes

## Flujo

Al elegir una película o un episodio, el reproductor propio consulta fuentes mediante
`/api/frame/api/stream`. En Automático prueba los proveedores ordenados por su historial local;
Bowler queda fuera de ese modo y solo se consulta por selección manual. Las fuentes obtenidas se
ordenan y se prueban desde el reproductor, sin preflight que descarte enlaces.

La búsqueda automática tiene un presupuesto total de 60 segundos. El vencimiento cancela la
consulta que esté en curso y termina con un mensaje que permite elegir otro servidor o reintentar.
Cambiar de título, de proveedor o cerrar el reproductor también aborta la búsqueda actual. Una
selección manual conserva el timeout propio del proveedor.

## Recuperación

Si una fuente no inicia o falla durante la reproducción, se prueba otra fuente del mismo proveedor
conservando el minuto. Al agotarlas, Automático busca otro proveedor sin repetir los ya probados.
Una selección manual no cambia de proveedor por sí sola. Las reglas de orden de idioma y la
excepción de Bowler están en [fuentes.md](fuentes.md).

## Huecos conocidos

La disponibilidad de proveedores externos no está garantizada. El límite evita una carga
indefinida, pero no convierte una fuente caída en una fuente reproducible.
