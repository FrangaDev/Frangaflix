# Complementos compartidos

Cada administrador puede compartir sus conexiones propias con cuentas activas. Se admite un propietario por usuario, entorno y proveedor. Las conexiones personales tienen prioridad y los permisos recibidos no se pueden delegar. Desconectar la cuenta de origen elimina sus permisos para ese proveedor y entorno.

El servidor descifra la configuración del titular. El destinatario recibe pases cifrados de su sesión. Cada solicitud comprueba el permiso, la cuenta del titular y su rol actual. Revocar el permiso impide nuevas lecturas, incluidos los pases anteriores a una nueva activación. Puede reproducirse lo ya cargado.
