# Build Vite con scripts clásicos

Entrada: web/index.html, scripts clásicos, CSS y recursos estáticos. Salida: dist compilado y
verificado, con las mismas variables globales y URLs de los scripts. No cambia la API.

| ID       | Entrada/acción                                       | Resultado esperado                                                          | Estado |
| -------- | ---------------------------------------------------- | --------------------------------------------------------------------------- | ------ |
| VITE-H01 | Compilar scripts dependientes, CSS, manifest e ícono | Conserva orden/defer y bytes de scripts; CSS compilado y recursos presentes | todo   |
| VITE-N01 | Falta un script copiado                              | Validación falla antes del deploy                                           | todo   |
| VITE-N02 | Alterar orden o convertir un clásico a módulo        | Validación falla aunque ambos archivos existan                              | todo   |
| VITE-N03 | Modificar bytes de un script sin cambiar HTML        | Validación falla                                                            | todo   |
| VITE-N04 | HTML referencia un recurso inexistente               | Validación falla                                                            | todo   |
| VITE-N05 | CSS compilado referencia un archivo inexistente      | Validación falla                                                            | todo   |

Se prueba el build real de Vite con una fixture mínima y el validador con archivos temporales.
La comprobación de dist en Pages local recorre login, catálogo, ficha, reproductor y modo TV,
a 375 px. La preview remota y el Cast físico se informan por separado.

Implementados 7 tests en tests/server/build-vite.test.js. Mutaciones detectadas y restauradas:
quitar la copia (H01), quitar el control de carga (N02), quitar comparación de bytes (N03),
omitir referencias HTML (N04) y omitir referencias CSS (N05). N01 introduce un archivo faltante
y comprueba ENOENT; el build sin copia también es rechazado por el caso positivo.

Pages local con D1 de prueba verificado; Chromium 1280/375 px recorre catálogo, ficha y controles
de reproducción con fixtures y navega en modo TV sin errores. No equivale a verificar la preview
remota ni reproducción de fuentes reales.
