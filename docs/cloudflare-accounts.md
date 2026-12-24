# Cuentas privadas en Cloudflare Pages

Frangaflix usa nombres de usuario y contraseñas elegidos por el administrador.
No hay registro público ni alta por correo. El alta web requiere una sesión de administrador.
El sitio sigue en `https://frangaflix.pages.dev` y los datos se guardan en D1,
base `frangaflix-users`, binding `DB`. No necesita Cloudflare Access ni un dominio propio.

Las vistas previas de ramas usan también `frangaflix-users` y los mismos administradores,
por pedido del usuario en FGX-036. Las cuentas, bibliotecas, progreso y ajustes se comparten
con producción; la cookie exige iniciar sesión en cada dominio. El cambio se aplica al
próximo despliegue de cada rama, no a las URLs inmutables de despliegues anteriores.

## Activación inicial

La configuración actual habilita las cuentas y asigna la administración a `fran`, `frangallardo` y
`franlopez` mediante `vars.ADMIN_USERNAME`, que acepta varios nombres separados por coma. El propietario ya confirmó la aplicación de las
migraciones y el alta inicial. El interruptor de FrameXTV del panel necesita la migración `0003`.

Para una instalación nueva, mantener `ACCOUNTS_ENABLED: "false"` hasta crear las
tablas y la primera cuenta. Estos pasos iniciales también pueden hacerse desde
Codespaces; no es necesario instalar herramientas en una computadora propia.

En tu computadora, con Node.js 22.16 o posterior, abrí una terminal en la raíz de
este repositorio actualizado y ejecutá:

```sh
npx wrangler@4.151.0 login
npm run db:migrate
npm run users:add -- --username fran
```

Wrangler abre el navegador para que autorices tu propia cuenta de Cloudflare.
El alta pide y confirma una contraseña de entre 6 y 256 caracteres sin mostrarla.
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

## Dar de alta y administrar amigos desde la web

1. Ingresar con una cuenta administradora, tocar el ícono de usuario y elegir
   **Administrar usuarios**.
2. En **Nueva cuenta**, elegir usuario y contraseña y tocar **Crear usuario**.
3. En la lista, usar **Cambiar contraseña**, **Deshabilitar** o **Habilitar**.

Los nombres tienen de 2 a 32 caracteres y las contraseñas, de 6 a 256.
Crear un nombre existente devuelve un error y no modifica su contraseña.
Cambiar una contraseña cierra las sesiones de esa cuenta y conserva sus datos.
Deshabilitar bloquea el acceso y conserva la biblioteca. No se permite deshabilitar
la propia cuenta administradora. Para cambiar tu propia contraseña, elegir esa
acción en tu fila y volver a iniciar sesión con la nueva.

Solo el servidor asigna la administración comparando el usuario autenticado con
`ADMIN_USERNAME` de la configuración. No existe un selector de roles ni una clave
administradora en el navegador, y las cuentas nuevas no pueden otorgarse ese permiso.
Un cambio en `ADMIN_USERNAME` exige un nuevo despliegue. Un nombre de la lista que todavía no
existe no tiene efecto hasta crear esa cuenta con `scripts/manage-users.mjs` o desde el panel.

## Panel de cuenta

En **Mi lista**, el selector «Tipo de título» permite mostrar Todos, Películas o
Series. Se combina con la búsqueda de la lista y los filtros generales; «Limpiar
filtros» restaura Todos. Sólo afecta la vista, no los títulos guardados. Se conserva
durante la navegación de la página y vuelve a Todos al recargar.

Las portadas de películas y series ofrecen un marcador en su esquina inferior
derecha para agregar o quitar el título de Mi lista sin abrir su ficha. Los títulos
ya guardados muestran el botón rojo con el marcador blanco relleno. Comparte la
biblioteca de la cuenta y actualiza todas las portadas del mismo título; no se
guardan identificadores de anime que todavía no estén resueltos a una ficha TMDB.
En celular (hasta 560 px), el círculo mide 32 px con icono de 18 px y área de toque
de 44 px; en escritorio conserva círculo de 44 px e icono de 20 px.
El marcador tiene fondo oscuro opaco y una silueta más ancha con trazo reforzado.

El ícono de usuario del encabezado abre el panel: nombre, rol, cantidad de títulos en Mi lista,
Seguir viendo y Vistos, estado de sincronización y acciones de la cuenta. Los administradores ven
además el interruptor **Usar FrameXTV como respaldo de video**, que aplica a todas las cuentas y
requiere la migración `0003_app_settings.sql`, y las últimas reproducciones medidas en ese
dispositivo (proveedor, servidor, capa, arranque y cortes, sin URLs). Si no está configurado,
ningún usuario tiene acceso al panel.

## Terminal opcional y recuperación

La consola sigue disponible como alternativa para recuperar acceso si perdés la
contraseña del administrador. No hace falta usarla para las altas normales.

Siempre desde la terminal del administrador, autenticada con Wrangler:

```sh
npm run users:add -- --username amigo1
npm run users:list
npm run users:password -- --username amigo1
npm run users:disable -- --username amigo1
```

Los nombres tienen entre 2 y 32 caracteres: letras sin acentos, números, punto,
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

Se sincronizan Mi lista, episodios vistos y el historial/minuto por título.
Seguir viendo abre directamente el episodio y minuto guardados, con el proveedor y
la versión de subtítulos elegidos, incluidos apariencia, desfase y velocidad. Esta
configuración se guarda al reproducir; los registros anteriores la incorporan en
la próxima reproducción. Si falla el proveedor guardado, se intenta una alternativa
conservando el minuto. No se guardan enlaces temporales de video o subtítulos; los
archivos personales de subtítulos deben volver a cargarse en cada dispositivo.
Las preferencias de volumen y calidad siguen siendo de cada navegador. No hace
falta una migración de D1 para estos datos.
El progreso se conserva localmente cada cinco segundos y se envía por lotes cada
quince segundos aproximadamente, además de al pausar o pasar a segundo plano.
Salir de golpe o perder la conexión puede dejar el último intervalo solo en ese
navegador hasta que se abra y sincronice nuevamente.

Al iniciar sesión, la app recupera los datos de la cuenta. Cada treinta segundos y
al volver a la pestaña consulta cambios de otros dispositivos. Los cambios sin
conexión quedan en una cola local asociada al usuario. No se ofrece importar la biblioteca anterior del navegador a una cuenta.
Cada usuario comienza con su propia biblioteca y recupera únicamente sus datos.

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

Desde **Mi cuenta → Cambiar contraseña**, cada usuario puede ingresar su contraseña
actual y confirmar dos veces la nueva (mínimo seis caracteres). Los campos tienen
un botón para mostrar u ocultar lo escrito. El cambio verifica la contraseña actual
con límites de intentos, conserva la biblioteca y cierra todas las sesiones: hay que
volver a ingresar con la contraseña nueva. Administración también pide confirmación
y permite mostrar las contraseñas al crear una cuenta o restablecerla.

La sección «Nuevos capítulos de tu lista», en Inicio y Mi lista, consulta las
fechas verificadas de las series guardadas y muestra capítulos de los últimos
30 días que todavía no están vistos. Usa la lista y los vistos de la cuenta,
sin una migración adicional de D1. Las consultas se hacen con dos series a la
vez y se reutilizan durante una hora; «Actualizar» permite forzar una revisión.
Una fecha de estreno no confirma que los proveedores ya tengan el video.

La sección comienza plegada y muestra cantidades de avisos y capítulos. Cada aviso
agrupa una serie y temporada e indica los capítulos nuevos por rangos o números.
Se puede abrir desde el primero pendiente o borrar el grupo con el botón ×. El descarte no
modifica vistos ni progreso; «Restaurar avisos borrados» lo revierte. Se recuerda
por usuario y episodio en ese navegador y dominio, durante 30 días. No se sincroniza
entre dispositivos. Un estreno posterior vuelve a generar un aviso. El contador
de Mi lista cuenta grupos y excluye los descartados.

Las series cuya fuente de metadatos agrupa temporadas por año (por ejemplo Naruto
y One Piece) consultan las listas reales de `/api/frame/season`. Se conserva la
numeración del proveedor de video; no se convierten años a temporadas por orden.
Los enlaces de reproducción esperan la lista confirmada antes de pedir video.
La equivalencia de enlaces antiguos por año solo se aplica cuando se identifica
un episodio único por título (y fecha, si hace falta). No requiere migrar D1.

## Historial por sesión

Aplicar `migrations/0010_viewing_sessions.sql` a la base D1 vinculada como `DB`. Agrega una tabla y su índice sin alterar `library_records`. Las consultas de `/api/account/viewings` usan el usuario de la sesión autenticada. La clave de sesión permite reintentar escrituras sin duplicar reproducciones. El borrado de la cuenta elimina sus sesiones por clave foránea.
