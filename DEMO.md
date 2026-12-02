# Autoescuela Bideberri · Demo pública
Esta rama usa las pantallas originales de Basurto, no la base de producción. No fusionar con main.

- 12 alumnos ficticios, tres profesores, tres vehículos, agenda relativa al día de acceso, históricos con niveles reales de evaluación, tres incidencias y bloqueo de mantenimiento.
- Vista de gerencia y profesores, consulta de fichas, reservas con comprobación local de solapes, valoraciones, incidencias y algunos cambios temporales. Las operaciones de gestión de cuentas, importación de archivos y publicación están desactivadas.
- La pizarra real abre un ejemplo esquemático de observación y prioridad, con tres pasos. Las coordenadas son orientativas, no una reproducción de un cruce real. El mapa depende de los proveedores cartográficos de la app.
- Todo el estado de gestión está en memoria de la pestaña. Restablecer recarga los datos de muestra. No introducir datos personales. La pizarra usa un almacén temporal en memoria.
- El Worker solo tiene binding ASSETS. No dispone de OFFICE, R2, secretos ni rutas de producción; todas las peticiones HTTP /api/ se rechazan. La demo intercepta sus llamadas a la API dentro del navegador. No hay sincronización real, ni autenticación real, ni persistencia compartida.

## Despliegue separado
En la rama demo-bideberri: npm ci y npx wrangler deploy.
wrangler.jsonc apunta exclusivamente al Worker admobility26-demo y al dominio personalizado demo.admobility26.com. No ejecutar el despliegue de main para esta demo. El despliegue requiere autorización de la cuenta Cloudflare y que el subdominio no esté asociado a otro servicio. No reutilizar el Worker basurto.
Los assets de Recorridos ya están compilados en static/routes; no hace falta reconstruirlos.

## Verificación antes de compartir
Abrir en una ventana privada; comprobar agenda diaria y semanal, filtros, historial de Ane, cambio de rol, incidencias, pizarra y tres pasos, reserva con solape y restablecimiento. Verificar que /api/bootstrap devuelve 403 mediante una petición HTTP directa, que no hay bindings de producción y que main no ha cambiado.
