# Progreso de reproducción

La rama `experimental/nuve-reproduccion` ordena Servidores y Ajustes de fuente según el
catálogo de cada cuenta. Royal Champion I, Addon Latam, Movy y Nuve+ encabezan la
lista. Las 17 fuentes retiradas se excluyen por identificador y nombre histórico.
Chromium validó ambos menús con los dos complementos conectados a una cuenta de prueba.

La prueba de Nuve+ con el enlace real sigue pendiente. El código de transporte de esa
prueba no cambió en FGX-088. El comportamiento del selector está en `docs/specs/fuentes.md`.

La rama `experimental/fgx-107-lat-add-pistas` recupera los rangos de LAT-ADD tras un HTTP 429.
Usa la espera del origen y conserva el proveedor y el minuto si el límite persiste.
La consulta inicial distingue fallos de sesión, del enlace y del servidor del complemento.
El comportamiento está en `docs/specs/complementos-personales.md`.

La rama `experimental/fgx-110-aiostreams-torbox` conecta AIOStreams a través del manifiesto
personal y reproduce los archivos de TorBox con el reproductor web. La prueba local validó
la configuración de Midnight, el acceso por rangos y las pistas integradas.
