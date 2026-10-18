# Progreso: descargas sin conexión

FGX-009 implementada en fgx-009-descargas-hls.

- MP4 conservado; HLS VOD sin cifrar y con audio integrado se guarda como fMP4 o TS.
- Preparar/guardar, progreso, bytes, cancelación y VTT separado con desfase activo.
- Guardado progresivo con selector nativo; alternativa Blob hasta 256 MiB.
- Sin cambios de servidor, servicios pagos, dependencias, D1 ni claves de usuario.
- 98 pruebas/35 archivos; 36 nuevas, todas detectaron mutaciones. 27 mutaciones restauradas.
- Clips sintéticos con audio/video: MP4 y TS completos decodificados; MP4 reproducido en Chromium.
- UI compilada 1280/375 px: preparación, guardado progresivo simulado, Blob real y cancelar.

Falta comprobar proveedores concretos y diálogo de guardado en dispositivos físicos. No admite
cifrado, audio externo, live, cambios de formato ni reanudación tras un corte. Ver FGX-009 y
specs/descargas.md para contratos y límites.
