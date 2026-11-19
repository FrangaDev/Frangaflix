# Complementos personales de reproducción

En **Tu cuenta → Administrar complementos**, cada usuario pega el enlace personal de
instalación de Nuve+ o Addon Latam. Puede conectar, actualizar o desconectar cada uno.
Frangaflix valida el manifiesto contra el proveedor antes de cambiar la configuración.
Un manifiesto rechazado deja activa la conexión anterior. El menú de servidores se
actualiza al conectar o desconectar.

Sólo aparecen las conexiones de la cuenta activa. El panel muestra el estado y nunca
vuelve a mostrar el enlace. El servidor almacena el enlace cifrado en D1 por cuenta y
proveedor. La exportación de la biblioteca no incluye complementos.

## Contrato

- `GET /api/account/addons` devuelve identificadores en `connected`.
- `PUT /api/account/addons` valida una sesión del mismo origen y recibe `provider`
  y `url`. Un valor `null` desconecta. El enlace debe terminar en `/manifest.json`,
  pertenecer al proveedor y anunciar el recurso `stream`. Pages admite hasta tres
  redirecciones HTTPS dentro de los dominios del mismo complemento. Conserva el
  manifiesto canónico para consultar fuentes. Distingue errores de red, tiempo de
  espera, redirecciones rechazadas y respuestas fuera del formato del manifiesto.
- `/api/frame/providers` incluye sólo las conexiones de la cuenta activa.
  `/api/frame/stream` obtiene el enlace de esa cuenta y consulta el video por
  IMDb o TMDB según los prefijos admitidos. Las series incluyen temporada y episodio.
- El reproductor recibe URLs HTTPS de medios con los transportes existentes. Las
  respuestas con torrents o acciones de apertura externa sin URL de video no
  representan fuentes reproducibles en el navegador.

## Configuración

Aplicar `0004_account_addons.sql` a la base del entorno y configurar
`ADDONS_ENCRYPTION_KEY` como secreto de 32 bytes en hexadecimal. Mantener la misma
clave para todos los despliegues que deban leer las conexiones de la misma base.
Si se cambia la clave, los enlaces anteriores deben volver a conectarse.

## Huecos conocidos

Los proveedores requieren enlaces personales válidos y pueden limitar el acceso a
algunos títulos. La compatibilidad efectiva depende del formato, el servidor de
medios y el navegador.
