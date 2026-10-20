# Extracción alternativa desde servidor (FGX-020)

| Caso    | Entrada                                                 | Resultado esperado                                                  | Nivel         | Estado  |
| ------- | ------------------------------------------------------- | ------------------------------------------------------------------- | ------------- | ------- |
| SRV-H01 | API sin fuentes, Valkyrie disponible                    | 200 con fuentes y signedUrl válido para la sesión                   | server        | new     |
| SRV-H02 | API pendiente y extractor entrega fuentes               | respuesta alternativa sin esperar API; consulta perdedora cancelada | server        | new     |
| SRV-H03 | navegador sin extractor externo, API propia con fuentes | conserva directa, firmada y respaldo                                | client/server | new     |
| SRV-N01 | ID/tipo/proveedor/episodio inválido                     | ninguna llamada de extracción externa                               | server        | new     |
| SRV-N02 | redirección, error o respuesta demasiado grande         | fallo controlado sin seguir destino ni filtrar detalle              | server        | new     |
| SRV-S01 | cancelar request durante extracción                     | solicitudes externas abortadas; sin penalización de proveedor       | server        | new     |
| SRV-H04 | fuente de extractor compartido en navegador             | conserva contrato incremental, idioma y subtítulos                  | client        | covered |

SRV-H05 comprueba que una API rápida evita llamadas extra. extracted-sources.test.js cubre los
casos de servidor y sources-performance.test.js SRV-H03 cubre que el navegador espera las fuentes
firmadas sin consultar servicios externos en paralelo. La cobertura de 800 ms del navegador para
otros proveedores se conserva y se prueba con Headhunter.

Mutaciones detectadas y restauradas: cobertura del servidor, límite de respuesta, redirección,
validación de parámetros, cancelación y espera del mismo origen.
