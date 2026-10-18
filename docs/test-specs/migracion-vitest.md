# Migración de pruebas a Vitest

Entradas: scripts clásicos, APIs y fixture D1 de la suite vigente; salida: verificaciones y códigos
HTTP existentes. La migración no modifica producción ni consulta proveedores reales.

| ID      | Nivel         | Entrada/acción                                        | Resultado esperado                                                         | Estado  |
| ------- | ------------- | ----------------------------------------------------- | -------------------------------------------------------------------------- | ------- |
| VIT-R01 | client/server | Ejecutar las 30 suites anteriores                     | Conservar todas sus aserciones en describe/it                              | covered |
| VIT-H01 | client        | Cambiar de episodio y título tras recordar subtítulos | Cada episodio conserva su propia versión española                          | todo    |
| VIT-H02 | client        | Pulsar el ojo dos veces                               | Alterna password/text, aria-pressed y etiqueta sin modificar la contraseña | todo    |
| VIT-N01 | client        | Confirmación diferente, luego corregida               | Formulario inválido con mensaje, válido al corregir                        | todo    |
| VIT-N02 | client/server | Introducir una aserción falsa temporal                | Solo falla el proyecto correspondiente, con salida distinta de cero        | todo    |

Los tests de integración que combinan API y VM (sync, descargas, OpenSubtitles y resume) se conservan
en server: necesitan las implementaciones nativas de Request y D1. El resto del frontend usa
happy-dom. Se conserva el DOM falso de controles multimedia/Cast por sus contratos específicos;
play-action usa elementos HTML reales sin reescribir sus verificaciones.

Comparación: 30 archivos originales, 895 llamadas estáticas a assert; tras migrar se conservan
las mismas 895 llamadas en 30 describe/it. Son sitios de aserción (varios se ejecutan en bucles),
no un recuento de ejecuciones ni una medición de cobertura. Se agregan 3 tests con 13 expect.
Las tres mutaciones (quitar identidad de episodio, impedir mostrar contraseña, aceptar confirmación
incorrecta) fueron detectadas por sus tests y restauradas. VIT-N02 falla con una prueba falsa
provisional en client y en server; ejecución remota de CI pendiente por acceso API.
