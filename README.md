# Control de asistencia de obra

Aplicación web móvil con API Node.js para Vercel. El repositorio contiene únicamente código genérico. Los datos de obra, coordenadas, nombres, formato PDF en blanco, contraseñas y credenciales se configuran como variables privadas en Vercel. Las asistencias se guardan en Supabase, cifradas por la aplicación. Nunca guardar registros, DNI, firmas, coordenadas, nombres del personal ni credenciales en un repositorio público.

## Pruebas y acceso del Staff

El administrador puede abrir «Configurar Staff y horario», ingresar uno o ambos DNI y guardar. Cada DNI vinculado desactiva solo el PIN de ese integrante. Los campos vacíos conservan el acceso previo. Se puede inicializar cada vínculo mediante STAFF_1_DNI o STAFF_2_DNI en el entorno privado. Usar el DNI como único factor permite la suplantación si se conoce el documento. Es recomendable usar PIN independientes en producción.

La opción de pruebas acepta entradas fuera de jornada, incluidos domingos, y las señala en el panel y el PDF. Se mantienen las verificaciones de GPS de operarios, firma, fecha, hora futura y duplicados. Los registros de prueba se guardan en la hoja del día. OPEN_TRIAL_DEFAULT solo se aplica antes del primer guardado en el panel.

## Reglas
- Radio de 20 m alrededor de las coordenadas configuradas y precisión GPS reportada máxima de 20 m. Solo para operarios. La primera validación ocurre al pulsar Activar ubicación o Continuar y se repite al enviar.
- Hora Perú (America/Lima), determinada en servidor al obtener la primera verificación GPS válida; si vence a los 10 minutos, se verifica y toma una nueva hora. Operarios puntuales hasta 07:10 inclusive; a partir de 07:11, tardanza. Se permite registrar tardanzas hasta el cierre.
- Staff: dos identidades configurables sin solicitar ni guardar ubicación. El PIN de cada integrante identifica su nombre antes de firmar. Ingresan DNI y hora real de ingreso del mismo día; se conserva la hora de envío. No se permiten horas futuras.
- Salida programada: lunes a viernes 17:00; sábado 13:00. Domingo cerrado. No prueba hora real de salida ni permanencia.
- Firma manuscrita dibujada o foto de firma JPEG/PNG/WEBP, convertida a JPEG. No es firma digital certificada.
- Un registro diario por DNI y por identidad Staff; duplicados rechazados atómicamente.
- PDF con formato de 13 filas por página, fecha, nombres, DNI, firma, ingreso, salida programada y paginación. La plantilla privada se configura en base64 (debe corresponder al diseño de registro A4 horizontal suministrado).

## Despliegue en Vercel
1. Importa este repositorio desde [New Project](https://vercel.com/new). Framework Preset: Other. `vercel.json` declara el directorio público y las funciones. 
2. Cumple las condiciones del plan: Hobby es personal/no comercial; un uso profesional necesita un plan permitido para tal propósito.
3. Para Supabase, crea las tablas en un proyecto dedicado con `esquema.sql`. Configura en Vercel `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y una clave de servidor aleatoria de 32 bytes en hexadecimal en `ASISTENCIA_DB_KEY`. Despliega la función `obra` de `supabase/functions/obra/index.ts`, sustituyendo el marcador por el resumen SHA-256 hexadecimal del texto de esa clave en una copia privada. La función comprueba su propia clave y usa la credencial interna de Supabase. Las tablas no tienen permisos de cliente. El build comprueba la lectura y escritura en un registro técnico independiente.
   Si hay un token privado de Blob, la primera inicialización importa los días y ajustes cifrados sin sustituir datos ni eliminar el original. Tras verificar la copia guarda un marcador para no reimportar días eliminados. Conserva el mismo SESSION_SECRET. Las jornadas se guardan por fecha, con revisión para controlar escrituras concurrentes. El almacenamiento anterior solo se usa como alternativa si no se ha configurado Supabase. Evita volver a versiones antiguas sin migrar los cambios.
4. Settings → Environment Variables: configura las variables de `.env.example` con los valores privados proporcionados por el responsable del proyecto. `ADMIN_PASSWORD` debe tener mínimo 12 caracteres, `SESSION_SECRET` al menos 32 y los códigos de Staff de 8 dígitos, distintos. El nombre del responsable es opcional (si se deja vacío se conserva el original de la plantilla). Nunca subir el archivo privado a GitHub.
5. Redeploy para aplicar las variables. El formulario y el botón Administrador comparten la raíz `/`. La antigua URL `/admin.html` redirige a la raíz. Prueba en obra desde un móvil con ubicación precisa. En el panel administra la fecha, filtros, tardanzas, firma y descarga/impresión del PDF.

## Seguridad y operación
- El servidor usa la fecha de Lima para todos. Solo para operarios usa una prueba de ubicación firmada y una segunda lectura al registrar. Guarda únicamente distancia y precisión, no coordenadas exactas del empleado.
- Sesión de administrador firmada, HttpOnly, Secure, SameSite=Strict con 8 horas de vigencia; límites de intentos para login y Staff. El PDF y listado no son públicos.
- Cifrado AES-256-GCM de los registros deriva de SESSION_SECRET. **No cambies ni pierdas ese secreto sin migrar y respaldar los datos cifrados**, o perderás acceso a registros anteriores. No reutilices secretos entre entornos.
- No hay lista de DNI previamente autorizados: un DNI ajeno conocido aún podría ser utilizado por otro operario. Complementar con verificación de identidad en obra si se necesita más certeza. GPS del navegador puede ser falsificado; la precisión puede ser insuficiente en interiores o en una construcción.
- Antes de usar con trabajadores, comunícales uso, finalidad, acceso y retención de sus datos; define eliminación y respaldo acordes a las obligaciones de tu organización. Ubicación consultada únicamente para registrar, no rastreo continuo.
- Control de tardanzas es informativo; el sistema no autoriza pagos, sanciones ni decisiones automáticas.

## Ubicación móvil

En Operario, pulsa **Activar ubicación**. La solicitud sale directamente de ese toque. Si el navegador ya tiene permiso puede verificar sin preguntar. El enlace de ayuda ofrece instrucciones para Chrome y Safari y permite copiar el enlace para salir de navegadores integrados. En navegadores compatibles, el diálogo incluye también el control nativo de ubicación. Si la primera lectura supera 20 m de imprecisión, se esperan mejores lecturas durante un máximo total de 30 segundos, sin seguimiento posterior. Una lectura válida todavía debe superar las comprobaciones del servidor.

## Desarrollo local
Node.js 20+: `npm install`, `npm test`, `npm run dev`; abre http://localhost:3000. Sin variables queda en vista previa, sin aceptar registros. No usar datos reales en pruebas.

### Eliminar las asistencias de una fecha

En Administración, selecciona la fecha y usa **Eliminar asistencias del día** debajo de la tabla. Al confirmar se borran todas las asistencias y firmas de esa fecha, aunque la búsqueda o un filtro oculte algunas filas. El sistema permite volver a registrar el mismo DNI ese día si el horario lo permite. Si alguien marca mientras confirmas, se cancela el borrado y se actualiza el listado. El borrado es irreversible y no afecta los PDF ya descargados.
