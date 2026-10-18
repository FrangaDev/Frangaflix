# Spec de tests: rendimiento y transporte de fuentes (`PERF`)

**Qué se prueba:** `createSources().resolve` y `backend` (`src/client/features/player/sources.js`),
orden y montaje de fuentes en el reproductor (`src/client/features/player/index.js:1167`),
medición por fuente (`src/client/features/player/health.js`) y transporte `/api/frame/media`
(`src/server/routes/frame.js`).
**Entradas:** proveedores habilitados, selección manual o Automático, latencia y respuesta de la
API de Pages y del extractor, marca `skipProxy`, URL directa o proxificada, señal de cancelación.
**Salidas y efectos:** proveedor y fuentes devueltos, consultas simultáneas, plazo de la carga,
URL montada en hls.js o `<video>`, capa de transporte usada, estadísticas en `localStorage`.
**Errores posibles:** plazo agotado (`Las fuentes tardaron demasiado…`), sin fuentes, cancelación
(`AbortError`), fallo de la fuente directa (CORS, 403, red), 400/403/502 del proxy.
**Niveles:** `client` (Vitest + happy-dom, reloj virtual) · `server` (Vitest + node) ·
`campo` (script desde la red del usuario) · `navegador` (manual).
**Tipos:** H feliz · B límite · N negativo · E borde · S estado/secuencia

Los tiempos de `client` usan un reloj virtual inyectado en el host (`setTimeout` y
`AbortSignal.timeout`), sin hora real ni red. Los casos `it.fails` documentan un defecto actual:
pasan mientras exista y deben convertirse en `it` en el mismo cambio que lo corrige.

## Casos

| ID       | Tipo | Nivel     | Dado / entrada                                                          | Esperado                                                                                 | Estado | Test                                |
| -------- | ---- | --------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------ | ----------------------------------- |
| PERF-H01 | H    | client    | API de Miner responde a los 100 ms                                      | resuelve a los 100 ms con `miner`; el extractor no se inicia                             | new    | sources-performance.test.js         |
| PERF-B01 | B    | client    | API colgada; 799 ms y 800 ms                                            | extractor no iniciado a 799 ms; iniciado una vez a 800 ms                                | new    | sources-performance.test.js         |
| PERF-B02 | B    | client    | Automático con todos los proveedores colgados; 59.999 ms y 60.000 ms    | sigue pendiente a 59.999 ms; a 60.000 ms rechaza con el mensaje de plazo agotado         | new    | sources-performance.test.js         |
| PERF-N01 | N    | client    | todos los proveedores responden sin fuentes                             | cada proveedor se consulta exactamente una vez; termina con error                        | new    | sources-performance.test.js         |
| PERF-S02 | S    | client    | cancelar la carga a los 10 ms (cambio de título)                        | rechaza con `AbortError`; no quedan consultas vivas                                      | new    | sources-performance.test.js         |
| PERF-S01 | S    | client    | Miner colgado; Valkyrie responde a los 200 ms                           | antes de 1 s resuelve con `valkyrie`                                                     | todo   | sources-performance.test.js (fails) |
| PERF-B03 | B    | client    | seis proveedores colgados                                               | 3 consultas simultáneas al arrancar; el máximo nunca supera 3                            | todo   | sources-performance.test.js (fails) |
| PERF-N02 | N    | client    | selección manual con API y extractor colgados                           | a los 60 s termina con una causa visible, no queda cargando                              | todo   | sources-performance.test.js (fails) |
| PERF-H02 | H    | client    | `recordSource` con URL que trae token y firma                           | guarda `startupMs`; no guarda ruta, consulta ni nombre de archivo                        | new    | sources-performance.test.js         |
| PERF-E01 | E    | client    | fuente `/api/frame/media` que envuelve `https://cdn-a.test/…`           | la clave de calidad usa `cdn-a.test`, no el dominio de Pages                             | todo   | sources-performance.test.js (fails) |
| PERF-H03 | H    | client    | dos fuentes: proxificada primero y `skipProxy` después                  | el reproductor monta primero la `skipProxy`; inglés sigue primero como orden             | todo   |                                     |
| PERF-H04 | H    | client    | fuente con URL directa y respaldo por proxy                             | hls.js recibe la URL directa                                                             | todo   |                                     |
| PERF-S03 | S    | client    | la directa falla con error de red/CORS fatal en el minuto 30            | se monta el respaldo de la **misma** fuente en el minuto 30, sin pasar a otra fuente     | todo   |                                     |
| PERF-S04 | S    | client    | directa y respaldo de una fuente fallan                                 | recién entonces pasa a la siguiente fuente conservando el minuto                         | todo   |                                     |
| PERF-N03 | N    | client    | FrameXTV deshabilitado por configuración y solo existe la capa FrameXTV | no se monta esa capa; mensaje visible de que no hay transporte disponible                | todo   |                                     |
| PERF-E02 | E    | client    | Cast o descarga de una fuente con URL directa                           | Cast y descargas siguen usando la URL `/api/frame/media`                                 | todo   |                                     |
| PERF-S05 | S    | client    | primera fuente lista; otro proveedor responde dentro del presupuesto    | la respuesta posterior se agrega como alternativa sin reiniciar la reproducción          | open   |                                     |
| PERF-H05 | H    | server    | playlist servida por la capa firmada                                    | variantes, `URI=` y segmentos salen firmados hacia el servidor del video, sin FrameXTV   | todo   |                                     |
| PERF-N04 | N    | server    | `/api/frame/media` con firma alterada, vencida o de otra sesión         | 403 sin contactar al destino                                                             | todo   |                                     |
| PERF-N05 | N    | server    | URL de extractor cuyo dominio no está en la lista de servidores         | no se firma; se usa la capa FrameXTV si está habilitada                                  | todo   |                                     |
| PERF-B04 | B    | server    | firma a 1 s de vencer, al vencer y 1 s después                          | 200, 403, 403                                                                            | todo   |                                     |
| PERF-N06 | N    | server    | FrameXTV deshabilitado por configuración                                | `/api/frame/media` con ruta del proxy FrameXTV responde 503 sin contactarlo              | todo   |                                     |
| PERF-C01 | H    | campo     | película y serie fijas, 5 rondas intercaladas antes/después             | p50 y p95 del tiempo al primer byte y a la primera fuente, tasa de fallos                | todo   |                                     |
| PERF-C02 | B    | campo     | metas desde la red del usuario                                          | primera fuente p50 ≤ 3 s; primer cuadro directo p50 ≤ 5 s y p95 ≤ 15 s; 0 cargas eternas | todo   |                                     |
| PERF-V01 | H    | navegador | Chromium 1280/375 px con la capa FrameXTV deshabilitada                 | película y episodio reproducen; el panel de diagnóstico muestra la capa usada            | todo   |                                     |

Estado: `todo` · `covered` (test existente) · `new` (escrito para esta spec) · `open`
(comportamiento sin definir, ver preguntas) · `wontfix` (con motivo).

## Preguntas abiertas

1. PERF-S05: ¿las alternativas que llegan después de iniciar se agregan al selector de fuentes en
   vivo, o solo se usan cuando la actual falla? El código actual devuelve un único proveedor.
2. PERF-N02: el techo de 60 s para selección manual se toma del plazo de Automático. Confirmar si
   la selección manual debe tener el mismo techo o uno propio.
3. PERF-N03/N06: ¿el interruptor de FrameXTV es una variable de Pages (servidor), una preferencia
   del navegador o ambas? Afecta solo al transporte de video, no al catálogo ni a `/api/stream`.

## Tests existentes sin caso asociado

- `sources.test.js` › `usa el extractor mientras la API tarda y cancela la consulta perdedora`
  cubre la cancelación de la consulta perdedora en tiempo real; PERF-B01 agrega los bordes.
- `player.test.js` comprueba el plazo de 15 s sin primeros datos; no tiene caso PERF propio.

## Verificación

- Las 4 pruebas `it.fails` se ejecutaron como `it` y fallaron en su aserción, no en el arnés.
- Mutaciones detectadas y restauradas: cobertura 800→700 ms (B01), plazo 60→59 s (B02),
  `early.data` ignorado (H01), API sin señal del llamador (B02, S02) y reintento ante cualquier
  estado (H01, N01).
