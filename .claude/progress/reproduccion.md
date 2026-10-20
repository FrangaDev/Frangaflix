# Progreso: reproducción

FGX-013, FGX-015 y FGX-016 están implementadas y validadas en
el historial recibido, con FGX-016 integrada mediante el PR #14 (`fe26c60`).

- Automático consulta hasta tres proveedores en paralelo, con API de Pages primero y extractor
  alternativo a los 800 ms; conserva alternativas tardías y corta toda consulta a los 60 s.
- La prioridad local conserva únicamente resultados agregados de proveedores y fuentes. La demora
  de una consulta con fuentes sólo desempata el orden; no guarda URLs ni sustituye éxitos, fallos
  o alternativas.
- `npm test`: 143 pruebas en 41 archivos, verde el 18/10/2026.
- Producción desde la red del usuario: _Spider-Man: Brand New Day_ retomó reproducción activa
  (posición 22:16) dentro de 15 s observados; _Breaking Bad_ T1 E1 inició dentro de 49 s
  observados, sin errores ni advertencias de consola.

Pendiente: confirmar migración y cuentas remotas de FGX-014. La disponibilidad real de proveedores y Cast físico no
se acredita desde la suite local.

FGX-018: revisión de Backrooms (FrameXTV Miner frente a Frangaflix Automático). Corregida la
clasificación de etiquetas 2K/4K y dimensiones explícitas; no cambia el perfil ABR ni la elección
del primer proveedor. Pendiente comparar listas HLS y tiempos reales: el entorno responde 403
al consultar los servicios. El extractor de Miner espera sus tres servidores; sigue pendiente
resolver esa espera sin perder alternativas de mayor calidad.

Evidencia del usuario para Backrooms: Miner XIX ofrece calidad única 1280×692 con Máxima calidad
seleccionada; las otras fuentes no cargan. El problema observado no se explica por el límite ABR
ni se resuelve sólo con la clasificación de etiquetas. Falta identificar la fuente concreta que
funciona en FrameXTV y el fallo de transporte/reproducción de esa misma fuente en Frangaflix.

Consulta real posterior: el extractor de Miner devolvió ocho fuentes en 0,906 s. Miami 2160p
respondió por el proxy de FrameXTV y su cabecera confirmó 3840×2080, H.264/AAC. La API de stream
falló por 429 del servicio de clave temporal tras 9,07 s. Sólo se leyeron listas y cabeceras de
inicialización: no se probó reproducción ni la ruta de Pages de producción. Detalle en FGX-018.

La lista maestra de Dallas declara una única variante 1280×692, coincidente con la captura.

Se conserva el último fallo en Ajustes → Fuente para diagnosticar el cambio silencioso de 2160p
a otra fuente. Incluye conexión y motivo controlado, sólo en memoria de la sesión.
