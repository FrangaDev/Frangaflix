# Recuperación histórica de Headhunter, Hog Rider y Lava Hound

FGX-082 retiró estos proveedores del catálogo y la reproducción. Los detalles siguientes
registran los protocolos y las verificaciones previas a su retiro.

Cuando `/api/stream` responde `success: false`, el adaptador intenta una extracción alternativa en `server/provider-recovery.js`. Una respuesta válida de la API conserva su ruta habitual.

- Headhunter (VidLink): cifra el TMDB ID con `enc-dec.app/api/enc-vidlink` y consulta `/api/b/movie` o `/api/b/tv`.
- Hog Rider (VidUp) y Lava Hound (VidFast): obtienen el token de la página, preparan las dos etapas de consulta y descifran la lista de servidores. Prueban hasta cuatro servidores internos hasta encontrar fuentes.
- Los destinos de extracción están limitados a los orígenes fijos de cada proveedor y `enc-dec.app`; no se siguen redirecciones. Los videos siguen usando el proxy multimedia existente.
- La extracción adicional tiene un límite conjunto de 18 segundos. El cliente permite 45 segundos para esos tres proveedores. No se realizan comprobaciones previas de reproducción ni se descargan videos.

Referencias del protocolo: https://github.com/smy778/EncDecEndpoints/tree/main/samples (`vidlink.py`, `vidup.py`, `vidfast.py`).

Diagnóstico del 16/10/2026: la API respondió sin fuentes de Headhunter y con errores `unexpected EOF` al abrir VidUp/VidFast para Matrix (TMDB 603); Hog Rider también falló para Harry Potter (671). Los ejemplos oficiales confirman el protocolo implementado. Las pruebas automatizadas usan respuestas simuladas, incluidas fallas del primer servidor, validación de origen y parámetros de episodios. Los orígenes pueden bloquear solicitudes desde Cloudflare o no tener un título: esta alternativa no garantiza disponibilidad ni reproducción real.

## Headhunter desde el navegador

La ruta principal de Headhunter ahora está en `web/provider-extractors.js`: prepara el identificador con `enc-vidlink` y consulta VidLink mediante el proxy existente `spatula.hybrows.workers.dev`, con `xpe=hls` y el origen/referente de VidLink. Si falla, se mantiene el adaptador de servidor anterior.

Comprobación específica: Ben 10 (TMDB 4686), T1 E1 devolvió dos calidades (360/720) y una pista de subtítulos por esa ruta. El proxy de la API de FrameX respondió con error 1015. Una lectura parcial posterior de multimedia recibió HTTP 429; por ello se verificó la obtención de fuentes, pero no se confirmó reproducción completa ni disponibilidad permanente del proxy.
