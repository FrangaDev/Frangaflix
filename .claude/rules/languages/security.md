# Seguridad

## Entrada

- No confiar en nada que venga del cliente: parámetros, headers, cookies ni cuerpos.
- Validar en el servidor siempre; la validación del cliente es solo comodidad.

## Proxies

- Lista blanca de origen, ruta y parámetros. Sin usuario ni contraseña en las URLs de destino.
- Sin redirecciones automáticas hacia destinos no validados.
- Chequeo de `Origin` en rutas que no deben llamarse desde otros sitios.
- Toda ruta de proxy exige sesión (excepto los pases firmados de Cast, que validan su firma).

## Autenticación y sesiones

- Contraseñas solo con PBKDF2 (`account-auth.js`); nunca otro esquema propio.
- En D1 se guarda el hash del token, nunca el token.
- Comparaciones de secretos en tiempo constante.
- Cookies de sesión `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax` como mínimo.
- Mensajes de login iguales para usuario inexistente y contraseña incorrecta.
- Límite de intentos en toda ruta que verifique una contraseña.
- Las acciones de administración verifican `ADMIN_USERNAME` en el servidor, no solo ocultando UI.

## Datos

- Consultas preparadas en D1.
- Nada de secretos ni datos personales en logs o Git. Los únicos tokens permitidos en URLs
  propias son los pases temporales de Cast, limitados a recurso/ámbito y sesión, revocables y
  excluidos de logs, diagnósticos y persistencia. Nunca poner cookies o contraseñas en URLs.
- Escapar todo texto externo antes de insertarlo en HTML.

## General

- Mínimo privilegio: una ruta solo accede a lo que necesita.
- Dependencias nuevas revisadas (mantenimiento, tamaño, permisos) antes de sumarlas.
