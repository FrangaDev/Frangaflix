# 🎬 Frangaflix

Tu sala personal de películas y series, con diseño oscuro, reproductor propio y consultas al proveedor mediante funciones Netlify.

🔒 **Repositorio privado:** [Frangallardo30/Frangaflix](https://github.com/Frangallardo30/Frangaflix)

🧪 **Versión de prueba anterior:** [Abrir Frangaflix](https://fran-cinema.frangalla.chatgpt.site)

Este repositorio es la fuente principal del proyecto. Los próximos cambios se aplican acá. La versión anterior de prueba puede quedar por detrás del repositorio.

## ▶️ Reproducción

La red de Fran bloquea FrameXTV: **Frangaflix · propio** es la opción principal. El catálogo, búsqueda, proveedores y fuentes se consultan en `/api/frame/*` a través de Netlify, sin que el navegador tenga que llamar directamente al dominio de FrameXTV. Las URL del proxy de FrameXTV se adaptan también a una ruta local; los servidores de video externos siguen dependiendo del acceso de la red.

El automático prueba todas las fuentes devueltas y cambia si la reproducción real falla. Prefiere inglés cuando está identificado, sin bloquear por idioma ni por comprobaciones previas. Conserva Headhunter y los otros proveedores conocidos aunque el catálogo los omita.

**FrameXTV · original** sigue siendo opcional y requiere acceso a su dominio. La reproducción real de Toy Story 5 y del enlace de Spider-Man no pudo comprobarse desde este entorno. Netlify tiene límites de tiempo, transferencia y tamaño para sus funciones; esta adaptación no garantiza que todos los videos o redes funcionen.

## ✨ Qué tiene

- 🔎 Búsqueda de películas y series, filtros y fichas con reparto y tráileres cuando están disponibles.
- ⭐ Mi lista y Seguir viendo, con progreso y episodios vistos.
- 📺 Temporadas y capítulos con cantidades, nombres y miniaturas; selección directa y paso a la siguiente temporada.
- ▶️ Controles propios, pantalla completa, modo cine, velocidad de reproducción e imagen en imagen según el navegador.
- 🎚️ Calidad, audio, fuentes y proveedores desde el reproductor.
- 🇦🇷 Búsqueda automática en todos los proveedores: prefiere inglés cuando está identificado y prueba las demás fuentes si hace falta, sin bloquear por idioma.
- 🔁 Cambio de fuente conservando el minuto y botón para descartar un audio incorrecto.
- 💬 OpenSubtitles, Subtitle Cat y archivos SRT/VTT; tamaño, color, fondo, desfase y corrección progresiva.
- 📱 Controles táctiles, bloqueo e instalación como app en navegadores compatibles.
- 💾 Exportación e importación de favoritos, progreso y preferencias.

Las funciones dependen de servicios externos. La presencia de un título en el catálogo no garantiza video disponible. El automático conserva también los proveedores conocidos si el catálogo los omite. Un panel muestra el resultado de cada proveedor. Las fuentes se prueban en el reproductor, sin comprobaciones de audio o muestreo previas que puedan descartarlas. Los idiomas se identifican a partir de las etiquetas de las fuentes: cuando falta ese dato, se muestra **Audio sin identificar** y se permite probar la fuente.

## 🚀 Cargarlo en Netlify

Importá **este repositorio** desde Netlify, en lugar de arrastrar únicamente la carpeta `dist`. Así se publican también las funciones necesarias para Subtitle Cat.

1. En Netlify, elegí **Add new project → Import an existing project → GitHub**.
2. Seleccioná **Frangallardo30/Frangaflix**. Si no aparece, autorizá ese repositorio en la conexión de GitHub con Netlify.
3. Dejá la rama **main** y confirmá los valores del archivo `netlify.toml`:

| Campo | Valor |
|---|---|
| Base directory | Vacío / raíz del repositorio |
| Build command | `npm run build` |
| Publish directory | `dist` |
| Functions directory | `netlify/functions` |
| Node.js | `22` |

4. Publicá el proyecto y probá una película, una serie y la búsqueda de Subtitle Cat.

El proyecto no necesita claves API ni variables de entorno para esta versión. Netlify genera los archivos desde `web/` y despliega los servicios de subtítulos y consultas al proveedor. Todavía no se verificó un despliegue real de esta versión en Netlify.

Al conectar la rama `main`, los próximos commits pueden disparar la actualización automática del sitio, según la configuración de Netlify.

## 🔐 Usuarios y acceso

Los usuarios, perfiles y acceso privado de la web quedan para la última etapa. Un repositorio privado protege el código en GitHub; el acceso al sitio publicado se configura por separado. Los favoritos y el historial se guardan en cada navegador, sin sincronización entre dispositivos.

Antes de cambiar de dirección, usá **Mis datos → Descargar respaldo JSON** en la versión de prueba. Después importalo en la nueva dirección: el almacenamiento del navegador es independiente para cada dominio.

## 🛠️ Desarrollo

Requiere Node.js 22 o posterior. No hay paquetes externos que instalar para compilar esta versión.

```bash
npm test
npm run build
npm run validate
```

| Carpeta / archivo | Función |
|---|---|
| `web/` | Archivos fuente de la interfaz y del reproductor |
| `server/frame.js` / `netlify/functions/frame.mjs` | Consultas al proveedor y adaptación limitada de su proxy multimedia |
| `server/subtitlecat.js` | Búsqueda y descarga limitada al dominio de Subtitle Cat |
| `netlify/functions/subtitlecat.mjs` | Adaptador de Netlify para `/api/subtitlecat/search` y `/api/subtitlecat/load` |
| `scripts/` | Compilación y validación |
| `tests/` | Pruebas de lógica y rutas |
| `netlify.toml` | Configuración de publicación |
| `dist/` | Salida generada; no se incluye en Git |

El servicio de Subtitle Cat acepta solo rutas del proveedor, valida métodos y orígenes y limita el tiempo de consulta. No aloja videos ni acepta URL arbitrarias como proxy.

## ✅ Verificación

Pasaron las pruebas de controles, recuperación, selección de audio, subtítulos, filtros, respaldos, temporadas y episodios. También pasó la búsqueda y descarga simulada de subtítulos a través del adaptador Netlify y la validación de scripts, manifest, iconos y rutas.

La reproducción sostenida, las funciones específicas de cada navegador y la publicación real en Netlify se verifican después del despliegue. La identificación de audio no escucha ni analiza acústicamente el video.

## 📚 Servicios y créditos

- [FrameXTV](https://framextv.xyz/api): catálogo y fuentes externas; el modo original conserva su iframe.
- [Cinemeta / Stremio](https://github.com/Stremio/stremio-addon-sdk): identificación y fichas.
- [TVmaze](https://www.tvmaze.com/api): temporadas, episodios y miniaturas; atribución CC BY-SA en la interfaz.
- [OpenSubtitles v3 de Stremio](https://blog.stremio.com/opensubtitles-addon-fixed/): búsqueda de versiones.
- [Subtitle Cat](https://www.subtitlecat.com/): versiones descargables de subtítulos.
- [HLS.js](https://github.com/video-dev/hls.js): licencia incluida en `web/vendor/HLS-LICENSE.txt`.

El uso de los contenidos está sujeto a los permisos de sus titulares y a las condiciones de cada proveedor.
