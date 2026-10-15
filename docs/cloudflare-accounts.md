# Cuentas privadas en Cloudflare Pages

Frangaflix usa nombres de usuario y contraseñas elegidos por el administrador.
No hay registro público, alta por correo ni endpoint para crear cuentas desde la web.
El sitio sigue en `https://frangaflix.pages.dev` y los datos se guardan en D1,
base `frangaflix-users`, binding `DB`. No necesita Cloudflare Access ni un dominio propio.

## Activación inicial

La configuración incluye la base D1 proporcionada por el propietario. El código
se publica primero con `ACCOUNTS_ENABLED: "false"` para que la web siga funcionando
mientras se crean las tablas y la primera cuenta. En ese estado los datos siguen
siendo locales; **todavía no hay sincronización de producción**.

En tu computadora, con Node.js 22.16 o posterior, abrí una terminal en la raíz de
este repositorio actualizado y ejecutá:

```sh
npx wrangler@4.151.0 login
npm run db:migrate
npm run users:add -- --username fran
```

Wrangler abre el navegador para que autorices tu propia cuenta de Cloudflare.
El alta pide y confirma una contraseña de entre 12 y 256 caracteres sin mostrarla.
No pegues contraseñas, tokens ni hashes en GitHub, logs o el chat.

Cuando terminen las migraciones y exista al menos una cuenta activa, cambiar
`vars.ACCOUNTS_ENABLED` a `"true"` en `wrangler.jsonc`, hacer commit y subir a `main`.
Esto inicia el despliegue de Pages. La base debe estar en la misma cuenta de
Cloudflare que el proyecto; si Pages solicita autorizar el binding D1, hacerlo allí.
No habilitar cuentas en un despliegue sin las tablas o sin un usuario disponible.

En producción, abrir **Cuenta**, ingresar, agregar un título a Mi lista y verificarlo
en otro navegador con el mismo usuario. Marcar un episodio, pausar un video y
comprobar también el minuto guardado. Luego cerrar sesión y verificar que otra
cuenta tenga su propia biblioteca. La validación local no reemplaza esta prueba.

## Dar de alta y administrar amigos

Siempre desde la terminal del administrador, autenticada con Wrangler:

```sh
npm run users:add -- --username amigo1
npm run users:list
npm run users:password -- --username amigo1
npm run users:disable -- --username amigo1
```

Los nombres tienen entre 3 y 32 caracteres: letras sin acentos, números, punto,
guion o guion bajo. Se guardan en minúsculas; `Fran` y `fran` son la misma cuenta.
Compartí cada contraseña con su destinatario por un canal privado.

- `users:add` crea una cuenta; si ya existe, restablece su contraseña y la reactiva.
- `users:password` cambia la contraseña de una cuenta existente y la reactiva.
- Ambas operaciones conservan lista y progreso y revocan las sesiones anteriores.
- `users:disable` bloquea la cuenta y revoca sus sesiones; conserva sus datos.
- `users:list` muestra únicamente usuario, estado y fecha, nunca hashes ni contraseñas.

La herramienta genera temporalmente SQL con permisos restringidos, lo ejecuta con
Wrangler y elimina el archivo. No existe una clave de administración dentro de la web.
Quien tenga permisos de edición sobre D1/Cloudflare también puede administrar cuentas.

## Datos, dispositivos y recuperación

Se sincronizan Mi lista, episodios vistos y el historial/minuto por título. Las
preferencias de volumen, calidad, subtítulos y fuentes siguen siendo de cada navegador.
El progreso se conserva localmente cada cinco segundos y se envía por lotes cada
quince segundos aproximadamente, además de al pausar o pasar a segundo plano.
Salir de golpe o perder la conexión puede dejar el último intervalo solo en ese
navegador hasta que se abra y sincronice nuevamente.

Al iniciar sesión, la app recupera los datos de la cuenta. Cada treinta segundos y
al volver a la pestaña consulta cambios de otros dispositivos. Los cambios sin
conexión quedan en una cola local asociada al usuario. No se importan datos de
un navegador compartido automáticamente: **Cuenta → Importar datos de este navegador
a mi cuenta** es una acción explícita. Los datos originales se conservan, y los
registros existentes en la cuenta, incluidas eliminaciones, tienen prioridad.

Las escrituras usan versiones por registro. Cambios en títulos distintos se pueden
combinar; ante un conflicto sobre el mismo registro se recupera el cambio ya
aceptado por el servidor. Las eliminaciones conservan una marca para impedir que
un dispositivo antiguo vuelva a agregar lo borrado. No se copian videos, URLs de
fuentes temporales ni contraseñas al almacenamiento de biblioteca.

Las cookies de sesión son HttpOnly, Secure y SameSite=Lax, duran hasta 30 días y
se guardan como hashes en D1. Las contraseñas usan PBKDF2-SHA256 con sal aleatoria
por cuenta y 100.000 iteraciones, compatibles con Workers. Hay límites de intentos
por usuario y por IP. Cambiar la contraseña, deshabilitar o cerrar sesión revoca
las sesiones correspondientes. Solo se acepta JSON del mismo origen para modificar
datos. Las APIs de fuentes y subtítulos también requieren sesión al activar cuentas.
El catálogo y los archivos estáticos no contienen bibliotecas privadas.

Para respaldar tu biblioteca podés seguir usando **Mis datos → Descargar respaldo**;
exporta los datos de la cuenta actual. D1 tiene límites de uso: revisar su consumo
real en Cloudflare; esta implementación no garantiza una cuota gratuita ilimitada.

## Desarrollo y pruebas

`npm test` incluye cuentas, SQL real en SQLite y sincronización de dos clientes.
Para probar el runtime de Cloudflare, primero preparar una base **local** con las
migraciones y un usuario de prueba. La herramienta admite `--local`, `--config`
y `--persist-to` para usar una configuración de pruebas separada. Nunca apuntar
pruebas destructivas o datos sintéticos a la base de producción.

Usar `wrangler pages dev --local-protocol https`: las cookies `__Host-` requieren
HTTPS. Verificar login, guardado y logout con el mismo directorio de persistencia
usado al aplicar migraciones. Los procesos del servidor deben reiniciarse al abrir
una nueva máquina; no se restauran desde un snapshot.
