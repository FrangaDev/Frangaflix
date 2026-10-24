# Modo TV y Android TV

## Flujo

La misma web admite `?tv=1`, detección de TV o activación desde **TV** en la cabecera. La preferencia manual se guarda por navegador; el enlace explícito activa TV en esa carga. Se desactiva desde Cuenta → Modo TV.

Flechas mueven el foco según la posición de los controles; OK activa el elemento. Los diálogos y paneles contienen el foco. Al cerrar se recupera el control anterior. Atrás cierra diálogos, servidores, ajustes, aviso de siguiente episodio, pantalla completa y búsqueda antes de regresar a ficha y catálogo. En el catálogo sin superposiciones el sistema puede ofrecer salir.

Izquierda/derecha ajustan los rangos; arriba/abajo permiten salir. Los campos de texto y selectores conservan la edición nativa. Play/pausa y avance/retroceso del control manejan el reproductor existente. Los márgenes laterales y el foco visible facilitan el uso a distancia. No se retiran opciones por estar en TV.

## APK experimental

`android-tv/` usa Android 8/API 26 o posterior, Java 17, Gradle 8.11.1 y un WebView actualizado (Chromium 120 o posterior recomendado por las APIs modernas de la web). El APK aparece en el launcher Android TV, funciona en horizontal y carga la misma web remota en modo TV. El APK experimental tiene ID distinto al de una futura versión estable. No incluye credenciales ni videos; requiere conexión e inicio de sesión.

La URL se fija al compilar mediante `-PappUrl=https://…frangaflix.pages.dev/`, restringida a HTTPS y dominios propios de Frangaflix. Por defecto apunta al alias de la rama TV. No se permite navegación principal externa, tráfico HTTP, acceso a archivos por WebView ni cookies de terceros. Los recursos HTTPS de proveedores siguen usando los mecanismos web existentes.

Los subtítulos locales usan el selector Android. Las descargas usan un selector de destino y mensajes por bloques con confirmación, limitados al origen de la app y al marco principal. No hay lectura arbitraria de archivos ni permisos generales de almacenamiento. Una descarga incompleta se elimina al cancelar; un fallo de eliminación se informa.

## Validación e instalación

El workflow **Compilar TV experimental** ejecuta la suite web, pruebas de control remoto en Chromium y compilación/lint Android. Entrega `Frangaflix-TV-experimental` con el APK de depuración; se instala habilitando aplicaciones desconocidas para el instalador de archivos de la Mi Box. Con ADB: `adb install -r app-debug.apk`.

El APK de depuración es para pruebas, no una release de Play Store. Su firma temporal puede cambiar entre ejecuciones: para actualizar con una firma distinta hay que desinstalarlo primero (se pierde la sesión local). No se incluye ninguna clave privada en Git. La URL del servidor no se cambia desde la app.

## Huecos conocidos

La prueba automatizada usa datos sintéticos; no acredita reproducción física, codecs, audio multicanal ni disponibilidad de proveedores. Hay que comprobar Movy, subtítulos, reanudación y controles en la Mi Box. Cast/imagen en imagen dependen de las APIs disponibles: Android WebView no ofrece el SDK Cast de Chrome. El botón existente conserva su comprobación de disponibilidad, sin prometer paridad de funciones del sistema. El selector de archivos/destino requiere un proveedor de documentos instalado en Android TV. Las funciones web se conservan; la compatibilidad completa del APK queda pendiente de esa prueba real.
