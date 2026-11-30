# Autoescuelas · versión 0.5.0

La misma aplicación muestra un inicio con las autoescuelas registradas. Cada centro conserva su nombre, logo PNG/JPG/WebP, imagen de portada opcional y dos colores. Los ajustes se guardan en el servidor; no se necesita recompilar para añadir o cambiar una marca.

Desde la cuenta de administración de Basurto, abrir **Autoescuelas**. Para dar de alta un centro: nombre, colores, logo, correo del primer administrador y clave del centro de al menos 12 caracteres. El identificador se genera automáticamente a partir del nombre y queda estable al editar el centro. La clave no se puede consultar después: se guarda mediante scrypt con sal. Al editar puede dejarse vacía para conservarla.

El primer administrador selecciona el centro, introduce su clave y pulsa **Activar administración · primer acceso**. Usa su correo y esa clave para elegir su contraseña personal. La activación inicial caduca a los 30 días. Luego crea profesores y gerente desde Usuarios. La clave del centro permite llegar al acceso personal; nunca sustituye el usuario, contraseña y permisos.

## Datos y compatibilidad

- Basurto mantiene el Durable Object existente `basurto-office-v1`, sus usuarios y todos sus datos. No se migra ni borra la base actual.
- Cada centro nuevo utiliza un Durable Object separado `school-office-v1:<identificador>`, en la misma jurisdicción europea. Sesiones, agenda, usuarios, incidencias y catálogo no se comparten.
- Las peticiones llevan el centro seleccionado. Un token de otra oficina no autentica. La lista pública solo expone nombre, imagen y colores, nunca correos ni hashes ni claves.
- Los archivos R2 se acceden a través del catálogo autenticado de cada oficina. Los identificadores de archivo/curso son aleatorios. Los vídeos locales siguen separados por cuenta y cifrados.
- Cambiar de centro exige finalizar la sesión sin pendientes. La copia cifrada local incluye la identidad del centro, para restaurar el espacio correcto sin conexión. Una autoescuela nueva requiere conexión para su primer acceso.
- La identidad del instalador se conserva para actualizar sin perder el almacén local; el nombre/icono del instalador siguen siendo Basurto. El nombre, logo, portada, colores y marca de agua dentro de la aplicación cambian con el centro.
- Basurto mantiene el acceso existente sin una nueva clave de centro hasta que su administrador la establezca en Autoescuelas. No se cambia ninguna contraseña del usuario durante el despliegue.

## Comprobaciones

78 pruebas JavaScript correctas, incluyendo claves, permisos de gestión, campos públicos, caducidad de concesiones y sesiones aisladas. Prueba HTTP local de alta de un segundo centro, activación de administrador, acceso con clave, rechazo de clave incorrecta y rechazo de sesiones cruzadas. Prueba visual de selección, acceso personal y regreso al selector con datos ficticios; ningún centro de prueba se crea en producción.

Pendiente de datos reales: añadir las marcas que proporcione el propietario. La recuperación de contraseña de nuevos centros requiere un flujo de recuperación específico; no reutiliza la clave de recuperación de Basurto. Los documentos/cursos importados conservan su contenido original, incluyendo los logotipos que tengan dentro.

Corrección del alta: se admiten mayúsculas, espacios y acentos enviados como identificador por instaladores 0.5.0. Se normalizan solo al guardar; el enrutado de oficinas sigue validando identificadores canónicos. Una colisión en un alta devuelve 409 y nunca sobrescribe otro centro.

## Inicio neutro y mantenimiento · 0.5.1

El selector usa colores neutros y el título Autoescuelas · AD Mobility, incluso al elegir una tarjeta y escribir la clave. La marca de cada centro se aplica después de verificar el acceso. La pantalla local de desbloqueo no muestra el logo de Basurto. El nombre del paquete se conserva para actualizar las instalaciones existentes.

Mantenimiento · AD Mobility permite entrar al centro elegido con la cuenta central del propietario, admobility26@gmail.com, y su contraseña habitual. Se verifica en la oficina central con límite de intentos. No se piden las claves de los centros ni se distribuye la contraseña. El servidor crea una sesión de administración del centro, de hasta una hora, con actor específico y registro de acceso y cambios. No consume la activación del administrador del centro. Los administradores y gerentes de los centros no adquieren acceso global. El propietario puede usar su acceso normal en Basurto. La variable de servidor PLATFORM_OWNER_EMAIL permite cambiar al propietario de forma controlada; no forma parte del formulario público.

Bloquear protege el almacén cifrado del dispositivo hasta volver a introducir su contraseña local. No elimina los datos ni sustituye Salir, que termina la sesión de cuenta. Sigue activo el bloqueo automático por inactividad.

Pruebas adicionales: autorización del propietario, rechazo de otros roles y cuentas, sesión limitada, auditoría, aislamiento, conservación de la primera activación, flujo HTTP completo y acceso visual en un centro ficticio.

## Suscripciones · 0.5.2

En el inicio, **Administrar plataforma · AD Mobility** autentica al propietario central y abre un panel con nombre del centro, estado y revisión. No carga alumnos, usuarios del centro, fichas ni incidencias. Permite Suspender uso, Reactivar y Dar de baja, con confirmación antes de cada cambio. Solo el propietario puede ejecutar estas operaciones; quedan registradas en auditoría.

Suspender y dar de baja bloquean las API del centro para todas las cuentas, incluidas sesiones ya abiertas y acceso técnico. Una baja también retira el centro del selector público. Los datos no se borran. La reactivación conserva cuentas e historial. Cambiar nombre/logo no reactiva la licencia. La administración global permanece disponible aunque el centro Basurto esté suspendido.

Los cursos alojados reciben un bloqueo de lectura que también cubre enlaces emitidos anteriormente. No se pueden retirar copias ya descargadas ni recursos ya cargados en otro navegador. Los instaladores 0.5.2 muestran una pantalla de suspensión al recibir la respuesta del servidor; conservan los pendientes cifrados y no interpretan la suspensión como falta de cobertura. La sesión local normal dura hasta ocho horas y, sin conexión, se permite trabajar hasta su caducidad; no hay bloqueo remoto instantáneo de un dispositivo desconectado. Instalar 0.5.2 en todos los dispositivos para aplicar la pantalla de bloqueo y la revisión periódica de caducidad.

Es control manual de derechos de uso, no una integración de cobros: el propietario decide cuándo suspender o reactivar. La baja es reversible y no equivale a borrar definitivamente datos personales.

Validación: 80 pruebas JavaScript, pruebas de cliente (423 no activa fallback offline y conserva pendientes), HTTP de suspensión/reactivación/baja y recuperación del propietario con su propio centro suspendido, vista del panel con cuentas y centros ficticios. Ninguna suscripción real se modifica durante las pruebas.

## Invitaciones y recuperación (0.5.4)

- Mantenimiento → Crear o editar autoescuelas permite crear centros sin clave compartida. Después, en la tarjeta del centro, «Invitar o recuperar acceso» crea una invitación para su primer administrador.
- El propietario también puede emitir recuperación para una cuenta activa de ese centro cuyo usuario sea un correo. No restablece la cuenta global de AD Mobility por esta vía.
- Administración y gerencia del centro tienen «Invitar profesor» y «Enlace de recuperación» para profesores. Las altas manuales y los usuarios existentes se conservan.
- Las invitaciones duran 48 horas; los enlaces de recuperación, una hora. Son aleatorios, de un solo uso, se almacenan mediante su huella y están separados por centro. Reemitir un enlace del mismo propósito y destinatario invalida el anterior. Al completar el alta se anulan los enlaces del destinatario.
- Recuperar no altera la contraseña hasta que la persona completa el formulario. Al cambiarla se invalidan sus sesiones. Una cuenta desactivada o modificada desde la emisión no puede recuperarse con el enlace anterior. No se cambian roles.
- No hay servicio de correo configurado: el operador copia y comparte el enlace privado con la persona. Nunca se envía ni se muestra su contraseña. Los usuarios antiguos que no sean correos mantienen el cambio manual de contraseña.
- El enlace se abre en el navegador. El token viaja en el fragmento, se retira de la barra al abrir y se envía exclusivamente al confirmar la nueva contraseña. No se inicia una sesión automáticamente ni se sobrescribe la sesión de otra persona.
- La versión nueva permite elegir centro y entrar con usuario y contraseña sin una segunda clave compartida ni selector de rol. La autorización personal sigue comprobándose en servidor. Las rutas de activación y acceso antiguas permanecen para clientes anteriores.
- Se recuerda únicamente el identificador público del último centro. Cambiar autoescuela sigue disponible; no se conserva por este mecanismo una contraseña ni se trasladan datos de cuentas.
- La clave de «Desbloquear este dispositivo» conserva el cifrado existente. Recuperar la cuenta no descifra materiales si se pierde esa clave.
- Pruebas: invitación inicial, profesor, recuperación, caducidad, reutilización, separación entre centros, permisos, revocación de sesiones y compatibilidad con el acceso anterior. Las pruebas HTTP usan centros ficticios locales.

## Seguridad y recuperación · 0.5.6

- Mantenimiento → Seguridad de mi cuenta: preparación TOTP de diez minutos; solo se activa tras comprobar un código. Diez códigos de recuperación de un solo uso, mostrados una vez. La activación revoca otras sesiones. La cuenta sigue funcionando como antes hasta que su titular lo active.
- Mantenimiento → Copias de seguridad: copia diaria a las 03:00 UTC y creación manual por centro. Datos SQL cifrados AES-256-GCM con `BACKUP_KEY` de Cloudflare. Archivos compartidos copiados en el bucket privado, deduplicados por objeto y ETag; no se incluyen vídeos ni materiales que solo existen en dispositivos.
- La clave de copias se conserva fuera de Git en `outputs/privado-copias/backup-key.txt`. No cambiarla ni borrarla: las copias existentes la necesitan. Las copias no se eliminan automáticamente; revisar periódicamente uso y retención del bucket.
- Restaurar exige contraseña del propietario, segundo factor si está activo y escribir el identificador del centro. Antes crea otra copia. Conserva permisos, contraseñas, MFA, suscripciones y registro de operaciones actuales. Cierra las sesiones e incrementa las versiones para rechazar cambios pendientes anteriores. Las operaciones confirmadas después de la copia quedan señaladas para revisión, sin devolver recibos falsos de confirmación. Un esquema incompatible se rechaza antes de restaurar.
- Las copias y restauraciones avanzan en lotes mediante alarmas persistentes del servidor. El panel muestra progreso; cerrar la pantalla no interrumpe el proceso. Una copia permite seguir trabajando. Una restauración bloquea temporalmente el centro: tras cinco fallos al recuperar archivos o datos queda pausada y permite reintentar desde mantenimiento; no abre datos parcialmente restaurados. Los archivos se verifican antes de restaurar y los cursos se publican al final.
- Las incidencias nuevas admiten borrador y envío pendiente cifrados. El seguimiento de incidencias existentes sigue requiriendo conexión para evitar cambios de estado con información desactualizada. Un registro local no significa que oficina lo haya recibido. Si cambian alumno, profesor, vehículo u horario se exige revisar la vinculación; completar la ficha no bloquea una incidencia de la misma clase.
- Los conflictos de fichas permiten comparar ambas versiones y decidir explícitamente. Cada sustitución conserva la ficha anterior en `sheet_revisions`. No se genera una nota media ni se mezclan automáticamente valoraciones.

Pruebas de restauración: SQLite aislado y almacén de objetos de pruebas, con corrupción, centro distinto, recuperación de archivos y conservación de permisos. También se prueba con el servidor local de Cloudflare y sus alarmas, interrupciones entre lotes, errores de archivos y fallos de transacción. Nunca se ha restaurado sobre datos reales como prueba.
