# Modo TV en la web

## Flujo

La misma web admite `?tv=1`, detección de TV o activación desde **TV** en la cabecera. La preferencia manual se guarda por navegador; el enlace explícito activa y guarda el modo TV. Se desactiva desde Cuenta → Modo TV. No requiere APK ni una aplicación propia instalada: se abre desde un navegador de la Mi Box.

Flechas mueven el foco según la posición de los controles; OK activa el elemento. Los diálogos y paneles contienen el foco. Al cerrar se recupera el control anterior. Atrás cierra diálogos, servidores, ajustes, aviso de siguiente episodio, pantalla completa y búsqueda antes de regresar a ficha y catálogo. En el catálogo sin superposiciones el navegador retoma su manejo habitual de Atrás.

Izquierda/derecha ajustan los rangos; arriba/abajo permiten salir. Los campos de texto y selectores conservan la edición nativa. Play/pausa y avance/retroceso del control manejan el reproductor existente cuando el navegador entrega esos eventos. Los márgenes laterales y el foco visible facilitan el uso a distancia. La guía inferior recuerda los controles y se oculta en reproducción.

En modo TV se desactivan los gestos de volumen y brillo sobre el video: no se captura el puntero ni se cancela el desplazamiento, y la superficie permite `pan-y`. Al soltar no se devuelve el foco al video. Tocar la superficie muestra los controles; reproducir/pausar y avanzar/retroceder se hacen con los botones visibles o teclas multimedia. Fuera de TV se conservan los gestos táctiles habituales. El cambio de modo se aplica sin volver a montar el reproductor.

## Funciones

No se duplica ni se recorta la aplicación: catálogo, búsquedas, cuentas, lista, vistos, progreso, ficha, episodios, proveedores, calidad, audio, subtítulos, descargas y opciones existentes usan el mismo código. La disponibilidad de Cast, pantalla completa, archivos y formatos de video sigue dependiendo de las APIs del navegador, como en la web habitual. No se cambia la consulta ni la reproducción de Movy.

## Validación

El workflow **Verificar web TV experimental** ejecuta la suite web y pruebas de control remoto en Chromium, con capturas de la misma aplicación a 1920×1080, 1280×720, 960×540 y celular de 375 px. Los datos del catálogo son sintéticos: esta prueba verifica interfaz y navegación, no fuentes reales.

## Huecos conocidos

Hay que comprobar reproducción, subtítulos, reanudación y controles en la Xiaomi Mi Box física, con un navegador actualizado. Algunos navegadores de TV capturan Atrás antes de entregarlo a JavaScript o usan un puntero virtual en lugar de teclas; en esos casos la web no puede cambiar el comportamiento del sistema. No se promete una app en el launcher de Android TV ni una instalación PWA si el navegador no la ofrece.
