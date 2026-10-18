# Checklists por dominio

Recorrer las que apliquen; cada ítem es un caso candidato. Saltear uno solo con motivo.

## Rutas de API

- [ ] camino feliz: código exacto y forma de la respuesta
- [ ] sin sesión → 401 (si la ruta está detrás del middleware)
- [ ] sesión vencida o de una cuenta desactivada → 401
- [ ] sin permiso (no admin) → 403
- [ ] método incorrecto → 405
- [ ] parámetro faltante, de más, con tipo incorrecto o demasiado largo → 400, nunca 500
- [ ] `Origin` de otro sitio → 403 donde corresponde
- [ ] el error tiene el formato del proyecto y no filtra detalles internos
- [ ] `Cache-Control` correcto

## Proxies de proveedores

- [ ] destino fuera de la lista blanca (otro origen, otra ruta, usuario/contraseña en la URL) → rechazo
- [ ] el proveedor redirige → no se sigue
- [ ] el proveedor tarda más que el timeout → error controlado
- [ ] el proveedor devuelve 404 / 500 / JSON inválido / respuesta enorme
- [ ] `Range` válido, inválido y ausente
- [ ] lista HLS: URLs relativas, absolutas y `URI="..."` reescritas; las que no son del proveedor quedan igual
- [ ] el cliente cancela el request → se cancela el `fetch` al proveedor

## Auth y sesiones

- [ ] usuario inexistente y contraseña incorrecta dan el mismo mensaje
- [ ] límites de intentos por usuario y por IP: borde, exceso y reinicio después de la ventana
- [ ] intentos concurrentes no saltean el límite
- [ ] cambio de contraseña cierra todas las sesiones
- [ ] logout borra la sesión y devuelve una cookie vencida
- [ ] cookie con formato inválido se ignora

## Biblioteca sincronizada (D1)

- [ ] lo que se guarda es lo que se lee (JSON ida y vuelta)
- [ ] versión: una escritura con versión vieja no pisa una más nueva
- [ ] borrado lógico: no aparece en el listado pero se sincroniza
- [ ] una cuenta no ve ni modifica la biblioteca de otra
- [ ] colecciones fuera de `favorites`, `history`, `watched` → rechazo

## Reproductor y fuentes (cliente)

- [ ] fuente que falla → pasa a la siguiente conservando el minuto
- [ ] todas fallan → error visible con acción para reintentar
- [ ] Bowler no entra en Automático; sí en selección manual
- [ ] fuente sin idioma declarado no se descarta en otros proveedores; Bowler solo acepta inglés/español identificados
- [ ] cambiar de título o episodio durante la carga → la respuesta vieja se ignora
- [ ] reanudar desde Seguir viendo: minuto, episodio, proveedor y subtítulos

## Subtítulos

- [ ] SRT y VTT válidos; archivo vacío; codificación rara; tiempos fuera de orden
- [ ] desfase positivo y negativo; desfase que deja cues con tiempo negativo
- [ ] búsqueda sin resultados; proveedor caído → se prueba el otro

## Modo TV y celular

- [ ] todo control nuevo alcanzable con flechas, con foco visible
- [ ] Atrás cierra menús antes de salir del reproductor
- [ ] 375 px de ancho sin scroll horizontal

## Historial de bugs del proyecto (siempre volver a probar)

- Cargas de Cast que fallaban sin aviso (commit `6aa2995`).
- Estados de conexión de Cast incorrectos (commit `da81d91`).
- Transporte de video y subtítulos de proveedores en Cast (commit `19814ce`).
- Tests que dependían de `web/audio-policy.js`, borrado en v1.2.0, y quedaron sin correr (`FGX-001`).
