# Descargas para ver sin conexión

## Uso

En el reproductor: Ajustes → Descargar. Los MP4 conservan su descarga directa. Para HLS, elegir
una calidad, esperar la preparación y tocar **Guardar archivo MP4/TS**. Mantener la pestaña abierta.
El panel muestra fragmentos, tamaño descargado y Cancelar. Si hay subtítulos externos activos,
se ofrece un WebVTT separado con el desfase y la velocidad ya aplicados; no se incrustan en el video.

El archivo es independiente de la web y se abre con un reproductor del dispositivo. Los TS se
pueden abrir, por ejemplo, con VLC. No se guarda una playlist m3u8 como si fuera una película.

## Compatibilidad

- HLS de duración finita, sin cifrado y con audio integrado. Listas maestras seleccionan la altura
  más cercana a la calidad elegida; Auto prioriza la mayor disponible.
- Un mapa de inicialización genera MP4 fragmentado; MPEG-TS se conserva como TS. No se cambia
  el códec, ni se transcodifica, ni se unen pistas externas de audio.
- Se mantienen parámetros del proxy y referente al resolver listas, mapas y segmentos relativos.
  Las fuentes protegidas conservan su ruta y sesión; no se agrega un proxy abierto ni se usan pases Cast.
- Se rechazan cifrado, audio externo declarado por la lista maestra, transmisiones en vivo,
  discontinuidades y cambios de inicialización. Un fallo de proveedor detiene la descarga.
- Los rangos exigen 206, bytes completos y Content-Range coherente cuando esté expuesto.
  Se validan contenedores y paquetes TS para no guardar páginas de error como video.

## Guardado y recursos

Con showSaveFilePicker, se escribe progresivamente al archivo elegido; la confirmación de Guardar
es un segundo gesto de usuario, después de conocer el contenedor. Un error o cancelación aborta
la escritura parcial. Al terminar todos los fragmentos se finaliza el archivo antes de informar éxito.

Sin esa API, se prepara un Blob de hasta 256 MiB y se muestra **Guardar archivo preparado**.
Superar ese límite descarta el resultado y recomienda un navegador de escritorio con guardado
directo. No se promete descargar películas grandes en todos los celulares. Los objetos temporales
se liberan al iniciar otra descarga, al cancelar, al salir o después de entregar el archivo.

Una descarga HLS activa por pestaña. Cambiar de ajustes no reinicia la tarea ni elimina Cancelar.
No hay ejecución en segundo plano: salir de la página cancela la descarga. Límites: lista 2 MiB,
segmento 64 MiB, 20.000 fragmentos y cuatro niveles de listas anidadas; timeout de 45 s por respuesta.

## Plataforma y validación

El dispositivo ensambla los bytes. No se agregan dependencias, servicios pagos, almacenamiento,
transcodificación ni migraciones. Las fuentes públicas usan su transporte existente; las protegidas
siguen generando solicitudes por segmento a su proxy y cuentan para las cuotas vigentes.

Vitest usa medios controlados, sin acceder a proveedores reales. Se generaron clips sintéticos
H.264/AAC de cuatro segundos: MP4 y TS ensamblados pasaron ffprobe y decodificación completa.
El MP4 reprodujo con Chromium nativo sin playlist ni acceso al origen HLS. Pages local a 1280/375 px
verificó el menú, progreso, cancelación, guardado progresivo con selector simulado y Blob real.
La disponibilidad del proveedor y el diálogo del sistema en cada dispositivo requieren prueba real.

## Huecos conocidos

No admite HLS cifrado, pistas de audio externas, listas en vivo, cambios de formato ni DASH.
No hay reanudación de una descarga interrumpida, y un enlace que venza puede obligar a empezar otra vez.
No convierte códecs: un archivo válido puede requerir otro reproductor compatible.
