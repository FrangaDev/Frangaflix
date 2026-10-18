# Transporte multimedia de extractores

Entradas: fuentes extraídas, URL pública de proxy, pase Cast y lista HLS de descarga.
Salidas: enlaces de API/proxy con ref/origin conservados; puente Cast autorizado y segmentos
resueltos dentro del mismo transporte. No cambia autenticación ni selección de proveedores.

| ID        | Tipo/nivel       | Entrada                                              | Resultado esperado                                                           | Estado  |
| --------- | ---------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------- | ------- |
| PROXY-H01 | feliz/client     | respuesta de Headhunter con MP4 y subtítulos         | consulta y enlaces usan api.framextv.tech/api/proxy y conservan ref/origin   | new     |
| PROXY-H02 | feliz/server     | prepare de API/proxy y lista relativa                | URL pública alternativa y puente con variantes, init, segmentos y subtítulos | new     |
| PROXY-N01 | negativo/server  | proxy con destino HTTP, credenciales o ruta parecida | no se autoriza como proxy; HTTP/credenciales/ruta inválidos rechazados       | new     |
| PROXY-S01 | estado/server    | pase con scope y solicitud Range                     | 206; no permite salir del directorio ni cambiar origen                       | new     |
| PROXY-H03 | feliz/client     | HLS de API/proxy con variante y ref                  | descarga conserva proxy y referente para init/segmentos                      | new     |
| PROXY-R01 | regresión/server | fuente de spatula antigua                            | conserva el contrato existente de pases                                      | covered |
| PROXY-B01 | navegador        | build con hls.js real y HLS sintético a 1280/375 px  | video avanza sin error JS ni descarga solicitada                             | new     |

Los límites y permisos del puente están cubiertos por cast-proxy.test.js y api-auth-contract.test.js;
los límites de descarga por hls-download.test.js. No se agregan nuevos límites ni rutas.

PROXY-H01 está en headhunter.test.js; H02/N01/S01 y pistas originales/listas ya proxificadas
en cast-proxy.test.js; H03 en hls-download.test.js. Se conservaron los casos anteriores y se
agregaron dos variantes de parámetros: total 100 pruebas/35 archivos. Cuatro mutaciones
específicas fueron detectadas y restauradas. PROXY-B01 se comprobó en Chromium con extractor
y hls.js reales y respuestas/medios sintéticos. La disponibilidad real se registró en FGX-010.
