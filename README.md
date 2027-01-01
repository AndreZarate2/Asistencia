# Control de asistencia de obra

Aplicación web móvil con API Node.js para Vercel. El repositorio contiene únicamente código genérico. Los datos de obra, coordenadas, nombres, formato PDF en blanco, contraseñas y credenciales se configuran como variables privadas en Vercel. Las asistencias se guardan en Supabase, cifradas por la aplicación. Nunca guardar registros, DNI, firmas, coordenadas, nombres del personal ni credenciales en un repositorio público.

## Registro por DNI

Al completar ocho dígitos, el servidor determina el rol y devuelve un nombre abreviado si lo conoce. Con «Cambiar DNI» se corrige el documento antes de registrar. La consulta no incluye la imagen de la firma.

- Los dos DNI de Staff se vinculan en «Configurar Staff y horario» o mediante STAFF_1_DNI y STAFF_2_DNI en el entorno privado. Los campos vacíos conservan el vínculo previo. El Staff ingresa su hora del día y firma si falta su firma.
- Un operario nuevo completa sus apellidos y nombres, verifica su ubicación y firma. En las siguientes visitas, después del DNI, basta pulsar «Verificar GPS y registrar» y conceder el permiso si el navegador lo solicita.
- Al confirmar, el servidor recupera la firma del perfil cifrado y deja constancia de su reutilización. Escribir el DNI por sí solo no crea una asistencia. El DNI no acredita la identidad del portador. Conviene comprobarla en obra.
- Durante la primera inicialización de Supabase se recupera la firma disponible más reciente de cada DNI a partir de las jornadas previas, sin sustituir perfiles ni modificar las jornadas. Se crea un marcador al terminar. Para actualizar una base existente con asistencias y control_obra, aplica únicamente el bloque de perfiles_obra de esquema.sql y despliega la función actualizada antes de publicar la web.

La opción de pruebas acepta entradas fuera de jornada, incluidos domingos, y las señala en el panel y el PDF. Se mantienen las verificaciones de GPS de operarios, firma, fecha, hora futura y duplicados. Los registros de prueba se guardan en la hoja del día. OPEN_TRIAL_DEFAULT solo se aplica antes del primer guardado en el panel.

## Reglas
- Radio de 20 m alrededor de las coordenadas configuradas y precisión GPS reportada máxima de 20 m. Solo para operarios. En el primer registro se valida al activar la ubicación y de nuevo al enviar la firma. Para una firma guardada se valida al confirmar y se comprueba la misma lectura en el servidor.
- Hora Perú (America/Lima), determinada en servidor al obtener la primera verificación GPS válida; si vence a los 10 minutos, se verifica y toma una nueva hora. Operarios puntuales hasta 07:10 inclusive; a partir de 07:11, tardanza. Se permite registrar tardanzas hasta el cierre.
- Staff: dos identidades configurables sin solicitar ni guardar ubicación. Ingresan DNI y hora real de ingreso del mismo día; se conserva la hora de envío. No se permiten horas futuras.
- Salida programada: lunes a viernes 17:00; sábado 13:00. Domingo cerrado. No prueba hora real de salida ni permanencia.
- Firma manuscrita dibujada o foto de firma JPEG/PNG/WEBP, convertida a JPEG. No es firma digital certificada.
- Un registro diario por DNI y por identidad Staff; duplicados rechazados atómicamente.
- PDF con formato de 13 filas por página, fecha, nombres, DNI, firma, ingreso, salida programada y paginación. La plantilla privada se configura en base64 (debe corresponder al diseño de registro A4 horizontal suministrado).

## Despliegue en Vercel
1. Importa este repositorio desde [New Project](https://vercel.com/new). Framework Preset: Other. `vercel.json` declara el directorio público y las funciones. 
2. Cumple las condiciones del plan: Hobby es personal/no comercial; un uso profesional necesita un plan permitido para tal propósito.
3. Para Supabase, crea las tablas en un proyecto dedicado con `esquema.sql`. Configura en Vercel `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y una clave de servidor aleatoria de 32 bytes en hexadecimal en `ASISTENCIA_DB_KEY`. Despliega la función `obra` de `supabase/functions/obra/index.ts`, sustituyendo el marcador por el resumen SHA-256 hexadecimal del texto de esa clave en una copia privada. La función comprueba su propia clave y usa la credencial interna de Supabase. Las tablas no tienen permisos de cliente. El build comprueba la lectura y escritura en un registro técnico independiente.
   Si hay un token privado de Blob, la primera inicialización importa los días y ajustes cifrados sin sustituir datos ni eliminar el original. Tras verificar la copia guarda un marcador para no reimportar días eliminados. Conserva el mismo SESSION_SECRET. Las jornadas se guardan por fecha, con revisión para controlar escrituras concurrentes. El almacenamiento anterior solo se usa como alternativa si no se ha configurado Supabase. Evita volver a versiones antiguas sin migrar los cambios.
4. Settings → Environment Variables: configura las variables de `.env.example` con los valores privados proporcionados por el responsable del proyecto. `ADMIN_PASSWORD` debe tener mínimo 12 caracteres, `SESSION_SECRET` al menos 32 y los DNI de Staff de 8 dígitos, distintos. El nombre del responsable es opcional (si se deja vacío se conserva el original de la plantilla). Nunca subir el archivo privado a GitHub.
5. Redeploy para aplicar las variables. El formulario y el botón Administrador comparten la raíz `/`. La antigua URL `/admin.html` redirige a la raíz. Prueba en obra desde un móvil con ubicación precisa. En el panel administra la fecha, filtros, tardanzas, firma y descarga/impresión del PDF.

## Seguridad y operación
- El servidor usa la fecha de Lima para todos. Solo para operarios usa una prueba de ubicación firmada y una lectura reciente al registrar. Guarda únicamente distancia y precisión, no coordenadas exactas del empleado.
- Sesión de administrador firmada, HttpOnly, Secure, SameSite=Strict con 8 horas de vigencia; límites de intentos para inicio de sesión y consulta de DNI. El PDF y listado no son públicos.
- Cifrado AES-256-GCM de los registros deriva de SESSION_SECRET. **No cambies ni pierdas ese secreto sin migrar y respaldar los datos cifrados**, o perderás acceso a registros anteriores. No reutilices secretos entre entornos.
- No hay lista de DNI previamente autorizados: un DNI ajeno conocido aún podría ser utilizado por otro operario. Complementar con verificación de identidad en obra si se necesita más certeza. GPS del navegador puede ser falsificado; la precisión puede ser insuficiente en interiores o en una construcción.
- Antes de usar con trabajadores, comunícales uso, finalidad, acceso y retención de sus datos; define eliminación y respaldo acordes a las obligaciones de tu organización. Ubicación consultada únicamente para registrar, no rastreo continuo.
- Control de tardanzas es informativo; el sistema no autoriza pagos, sanciones ni decisiones automáticas.

## Ubicación móvil

En Operario, pulsa **Activar ubicación**. La solicitud sale directamente de ese toque. Si el navegador ya tiene permiso puede verificar sin preguntar. El enlace de ayuda ofrece instrucciones para Chrome y Safari y permite copiar el enlace para salir de navegadores integrados. En navegadores compatibles, el diálogo incluye también el control nativo de ubicación. Si la primera lectura supera 20 m de imprecisión, se esperan mejores lecturas durante un máximo total de 30 segundos, sin seguimiento posterior. Una lectura válida todavía debe superar las comprobaciones del servidor.

## Desarrollo local
Node.js 20+: `npm install`, `npm test`, `npm run dev`; abre http://localhost:3000. Sin variables queda en vista previa, sin aceptar registros. No usar datos reales en pruebas.

## Administración de asistencias y perfiles

Selecciona la fecha y pulsa **Eliminar** en la fila correspondiente. Verifica el DNI, el nombre, la fecha y la hora antes de confirmar. La eliminación es irreversible y solo afecta esa marcación. El perfil, la firma guardada, otras asistencias y los PDF ya descargados se conservan. Una nueva marcación del mismo día queda sujeta a las reglas habituales.

En **Editar perfil** consulta el DNI para corregir el nombre de un operario o pedir una nueva firma en el siguiente ingreso. Verifica la identidad antes de guardar. Las correcciones se aplican a futuras asistencias. Para cambiar un DNI de Staff usa **Configurar Staff y horario**. Las firmas no se transfieren entre documentos.
