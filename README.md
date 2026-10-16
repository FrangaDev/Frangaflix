# 🎬 Frangaflix

Tu sala personal de películas y series, con diseño oscuro, reproductor propio y consultas al proveedor mediante funciones Netlify.

🔒 **Repositorio privado:** [Frangallardo30/Frangaflix](https://github.com/Frangallardo30/Frangaflix)

✅ **Versión estable comprobada:** [Abrir Frangaflix](https://frangaflix.frangalla.chatgpt.site)

La interfaz 1.3 usa pantallas y URLs separadas para Inicio, fichas y reproducción. El tag `v1.2.0` conserva el respaldo estable anterior a este rediseño.

Este repositorio es la fuente principal del proyecto. Los próximos cambios se aplican acá. La versión anterior de prueba puede quedar por detrás del repositorio.

## ▶️ Reproducción

La red de Fran bloquea FrameXTV: **Frangaflix · propio** es la opción principal. El catálogo, búsqueda, proveedores y fuentes se consultan en `/api/frame/*` a través de Netlify, sin que el navegador tenga que llamar directamente al dominio de FrameXTV. Las URL del proxy de FrameXTV se adaptan también a una ruta local; los servidores de video externos siguen dependiendo del acceso de la red.

El automático conserva todos los proveedores disponibles y cambia si una fuente falla. Miner usa su resolvedor Movy, Valkyrie usa Videasy y CineJoy dispone de su ruta especial; los demás continúan por la API general. Miner y Valkyrie se prueban primero porque se confirmaron fuentes en inglés hasta 2160p. Bowler queda disponible únicamente mediante selección manual y nunca participa en Automático.

**FrameXTV · original** sigue siendo opcional y requiere acceso a su dominio. La versión 1.2.0 fue comprobada en la página privada: Miner y Valkyrie devolvieron y reprodujeron manifiestos HLS válidos para Spider-Man. La disponibilidad futura continúa dependiendo de servicios externos.

## ✨ Qué tiene

- 🔎 Búsqueda de películas y series, filtros y fichas con reparto y tráileres cuando están disponibles.
- ⭐ Mi lista y Seguir viendo, con progreso y episodios vistos.
- 📺 Temporadas y capítulos con cantidades, nombres y miniaturas; selección directa y paso a la siguiente temporada.
- 🔗 URLs independientes para cada ficha y cada reproducción, con navegación Atrás/Adelante y recarga directa.
- ▶️ Controles propios, pantalla completa, modo cine, velocidad de reproducción e imagen en imagen según el navegador.
- 🎚️ Calidad, audio, fuentes y proveedores desde el reproductor.
- 🇦🇷 Búsqueda automática en todos los proveedores: prefiere inglés cuando está identificado y prueba las demás fuentes si hace falta, sin bloquear por idioma.
- 🔁 Cambio de fuente conservando el minuto y botón para descartar un audio incorrecto.
- 💬 OpenSubtitles, Subtitle Cat y archivos SRT/VTT; tamaño, color, fondo, desfase y corrección progresiva.
- 📱 Controles táctiles, bloqueo e instalación como app en navegadores compatibles.
- 💾 Exportación e importación de favoritos, progreso y preferencias.

Las funciones dependen de servicios externos. La presencia de un título en el catálogo no garantiza video disponible. Las fuentes se prueban en el reproductor, sin comprobadores de audio que puedan descartarlas prematuramente. Los idiomas se priorizan cuando el proveedor los identifica, pero ninguna fuente se elimina únicamente por no declarar idioma.

## ☁️ Cloudflare Pages

El destino actual es Cloudflare Pages. Usá la raíz del repositorio, `npm run build:pages`
como comando de compilación y `dist` como directorio de salida. Las funciones
`functions/api/frame/[[path]].js` y `functions/api/subtitlecat/[[path]].js`
atienden las APIs en el mismo dominio; no basta con subir solamente `dist`.
No requiere claves API. Se conserva el adaptador anterior de Netlify.

Para desarrollo local, después de compilar:

```bash
npx wrangler@4.151.0 pages dev dist
```

`wrangler.jsonc` fija la fecha de compatibilidad y el directorio de salida.
Pages usa su fallback SPA predeterminado para las rutas `/title/*` y `/watch/*`
(no agregar un `404.html` al frontend). El runtime local permite comprobar las
rutas, pero la disponibilidad de catálogo, videos y subtítulos depende de los
proveedores externos y de la red. No se ha verificado un despliegue público en
Cloudflare ni la reproducción real con estos cambios.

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

Hay soporte de cuentas propias para Cloudflare Pages, con usuarios y contraseñas
que administra el propietario, sin registro público. Sincroniza Mi lista,
episodios vistos y progreso mediante D1. La configuración habilita las cuentas y
asigna el panel **Mi cuenta → Administrar usuarios** al usuario `fran`, para crear,
habilitar, deshabilitar y cambiar contraseñas desde la web sin usar la consola.

La administración, activación e importación de datos existentes están explicadas
en [Cuentas privadas en Cloudflare Pages](docs/cloudflare-accounts.md).
Las preferencias del reproductor siguen siendo locales a cada navegador.

## 🛠️ Desarrollo

Requiere Node.js 22.16 o posterior. No hay paquetes externos que instalar para compilar esta versión.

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

Pasaron las pruebas de controles, recuperación, orden y cambio de proveedores, exclusión automática de Bowler, subtítulos, filtros, respaldos, temporadas y episodios. También pasaron el adaptador Netlify, sus rutas compatibles, la búsqueda simulada de Subtitle Cat y la validación de scripts, manifest e iconos.

La versión estable quedó comprobada en ChatGPT Sites antes de publicarse en este repositorio. El despliegue posterior en Netlify debe verificarse nuevamente porque su entorno de funciones es diferente.

## 📚 Servicios y créditos

- [FrameXTV](https://framextv.xyz/api): catálogo y fuentes externas; el modo original conserva su iframe.
- [Cinemeta / Stremio](https://github.com/Stremio/stremio-addon-sdk): identificación y fichas.
- [TVmaze](https://www.tvmaze.com/api): temporadas, episodios y miniaturas; atribución CC BY-SA en la interfaz.
- [OpenSubtitles v3 de Stremio](https://blog.stremio.com/opensubtitles-addon-fixed/): búsqueda de versiones.
- [Subtitle Cat](https://www.subtitlecat.com/): versiones descargables de subtítulos.
- [HLS.js](https://github.com/video-dev/hls.js): licencia incluida en `web/vendor/HLS-LICENSE.txt`.

El uso de los contenidos está sujeto a los permisos de sus titulares y a las condiciones de cada proveedor.

## Modo TV / TV Box

El sitio reconoce identificadores habituales de Android TV, Fire TV, Tizen y webOS.
Si el navegador del dispositivo usa un identificador genérico, se puede activar
**Mi cuenta → Modo TV**; la elección queda guardada en ese navegador. La misma
opción permite desactivarlo.

El modo amplía textos y controles y resalta el elemento seleccionado. Las flechas
mueven el foco y desplazan las filas; OK/Enter activa la selección. Atrás cierra
primero los menús, vuelve de los ajustes y luego del reproductor a la ficha.
Los botones multimedia de reproducir/pausar y adelantar/retroceder se usan cuando
el navegador los entrega a la página. Los campos de texto, selectores y barras
conservan sus controles nativos.

Esta adaptación funciona dentro del navegador del TV/TV Box; no genera una APK ni
modifica Cast. La reproducción y el teclado en pantalla dependen de las capacidades
del navegador instalado. La validación automatizada simula el control remoto en
Chromium; la compatibilidad física debe comprobarse en cada dispositivo.
