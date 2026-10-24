# Modo TV web

FGX-079 terminado en `experimental/fgx-079-tv-sin-gestos`, basado en FGX-078. No integrado en main y sin APK.

Preview: https://f94e49a0.frangaflix.pages.dev/?tv=1. Los arrastres sobre el video ya no cambian volumen/brillo, capturan el puntero, cancelan el movimiento ni vuelven a enfocar el video en TV. La superficie permite desplazamiento vertical nativo. Los botones siguen funcionando; fuera de TV se conservan los gestos.

Validación: `npm run check` con Node 22, 392 pruebas en 77 archivos, formato, lint, build y validate verdes. CI 40098104066 y workflow TV 40098101146 correctos en f559eaad. Chromium comprobó navegación en cuatro tamaños, scroll táctil real en ambos lados del reproductor TV y retorno del gesto normal de volumen al salir de TV.

Pendiente confirmar el resultado en TV Browser de la Mi Box física. Ver `docs/tasks/FGX-079.md` y `docs/specs/modo-tv.md`.
