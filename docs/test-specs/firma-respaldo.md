# Firma del respaldo del navegador (FGX-022)

Entradas: POST autenticado /api/frame/attach, proveedor y hasta 32 URLs de extracción (64 KiB
máximo); fuentes/ciudades adicionales y señal de búsqueda. Salida: pases propios sólo para HLS
de CDNs conocidos. No hay fetch de video ni sondeos de disponibilidad durante la firma.

| ID      | Nivel     | Caso                                                                                    | Resultado esperado                                    | Estado |
| ------- | --------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------ |
| FIR-H01 | server    | tres proveedores, CDN conocido y fuente 2160p                                           | 200, pase válido con Referer/Origin fijo; cero fetch  | new    |
| FIR-N01 | server    | host ajeno, IP/localhost, HTTP, credenciales, puerto no 443, ruta sin m3u8, proxy falso | ninguna firma; cero fetch                             | new    |
| FIR-N02 | server    | proveedor ajeno, estructura inválida, JSON inválido                                     | 400                                                   | new    |
| FIR-N03 | server    | sin sesión/origen o con origen ajeno, tipo ajeno, GET                                   | 403/403/415/405                                       | new    |
| FIR-B01 | server    | 31/32/33 fuentes; cuerpo mayor de 64 KiB                                                | 200/200/400 y 413                                     | new    |
| FIR-H02 | client    | API falla, extractor entrega UHD y una fuente ajena                                     | UHD firmada; ambas fuentes conservadas                | new    |
| FIR-S01 | client    | ciudad tarda más que la primera                                                         | se firma al llegar, con sus subtítulos intactos       | new    |
| FIR-N04 | client    | firma responde error                                                                    | conserva fuentes y transportes anteriores             | new    |
| FIR-S02 | client    | cancelación mientras firma                                                              | aborta y no devuelve fuentes viejas                   | new    |
| FIR-C01 | campo     | firma, lista, init y segmento desde Worker con handler real                             | respuestas HTTP y tamaños sin exponer URLs            | new    |
| FIR-V01 | navegador | Backrooms 2160p en red del usuario                                                      | cuadro de video efectivo, sin afirmar desde los tests | todo   |

FIR-AUTH: api-auth-contract.test.js comprueba POST canónico/heredado con sesión real de la
fixture, y rechaza cookie ausente o sólo bien formada (401), antes de llegar a firmar.
FIR-P01: frame-transport.test.js comprueba que 1.105 firmas concurrentes con igual origen y
encabezados comparten un HMAC; orígenes/encabezados distintos conservan pases distintos.

Trece mutaciones detectadas/restauradas para los casos de firma, validación, límites, entrega
inicial/tardía, conservación, cancelación, sesión real y parámetros. FIR-P01 falló antes del
arreglo: 1.105 firmas concurrentes frente a 1. La comprobación remota FIR-C01 se detalla en FGX-022.
