# Extracción y prueba independiente de fuentes

## Resultado observado el 20/10/2026

Se consultaron los extractores ya presentes en `src/shared/provider-extractors.js` mediante
`recoverExtractedSources`, sin usar credenciales de producción. Título de referencia:
Backrooms, ID TMDB 1083381, película.

| Proveedor | Fuentes | Subtítulos | Tiempo de extracción + una lista | Primera lista consultada        |
| --------- | ------- | ---------- | -------------------------------- | ------------------------------- |
| Miner     | 8       | 2          | 5,452 s                          | HTTP 200, HLS, una variante     |
| Valkyrie  | 5       | 0          | 7,095 s                          | HTTP 200, HLS, cuatro variantes |

Miner declaró Auto, 1080p, 720p, 480p, 2160p y 360p; Valkyrie declaró Auto hasta 4K,
1080p, 720p, 480p y 2160p. Estas etiquetas no prueban resolución efectiva.
Sólo se leyó la primera lista de cada proveedor; no se siguieron sus variantes ni se
descargaron segmentos. No se guardaron videos, enlaces temporales o claves.

La extracción y recepción de manifiestos están comprobadas desde este entorno. La reproducción
efectiva, la identidad audiovisual, el audio, CORS en el navegador del usuario y la estabilidad
siguen pendientes.

## Qué sabemos del flujo

El dominio `https://framextv.xyz/` respondió HTTP 301 hacia `https://framextv.cc/`.
La conexión al segundo dominio fue rechazada por el proxy del entorno con HTTP 403.
No se descargó el bundle vigente y no se afirma que los extractores coincidan con la versión
actual de esa web. El nombre de bundle citado en el chat anterior no se trata como evidencia nueva.

El código de Frangaflix implementa estos contratos:

- Miner solicita una semilla temporal y consulta ciudades en `api.wecollege.net`; transforma
  la respuesta en memoria con el protocolo Movy.
- Valkyrie consulta la misma familia de endpoints y usa `enc-dec.app` para interpretar respuestas.
- Headhunter y Super Barbarian tienen adaptadores para VidLink y CineJoy. No fueron consultados
  en esta comprobación y no se declara que estén operativos.
- Las respuestas se normalizan en fuentes HLS/MP4 y subtítulos. Pages agrega el transporte
  firmado; la resolución del navegador puede solicitar su firma mediante el endpoint existente.

```mermaid
flowchart LR
  ID[ID TMDB y proveedor] --> Pages[Resolución en Pages]
  Pages --> API[API de fuentes]
  Pages --> Extractor[Extractor del proveedor]
  API --> Sources[Fuentes normalizadas]
  Extractor --> Sources
  Sources --> Select[Selección de fuente y conexión]
  Select --> Video[Video propio con hls.js o HLS nativo]
  Video --> Evidence[Buffer, dimensiones y cuadros presentados]
```

El nuevo [laboratorio](specs/laboratorio-fuentes.md) permite comprobar ese último tramo
sin introducir cambios automáticos de fuente que oculten qué conexión funcionó.
No se necesita copiar la aplicación privada de FrameXTV ni incrustar su reproductor para probar
los enlaces que devuelven estos adaptadores.

## Repetir la prueba

En un entorno de desarrollo con Node 22:

```sh
npm ci
npm run build
npx wrangler@4.151.0 pages dev dist --binding ACCOUNTS_ENABLED=false
```

Usar sólo en el servidor local de desarrollo. Abrir `/laboratorio/`, ingresar `1083381`,
elegir **Miner**, consultar y probar una fuente/conexión. Después repetir con **Valkyrie**.
No aplicar la desactivación de cuentas a una preview pública ni a producción.
Para evaluar la capa firmada se necesita una cuenta y D1 local de prueba según
[cuentas](cloudflare-accounts.md); sin sesión esa capa no se ofrece.

La comparación completa debe incluir inicio desde cero, reanudación, pausa, avance y
reproducción sostenida desde la red del usuario. La rama no se integra automáticamente
en main aunque las pruebas unitarias pasen.
