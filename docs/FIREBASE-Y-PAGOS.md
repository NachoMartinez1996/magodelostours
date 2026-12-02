# Verificación de Firebase y pagos
1. Abrir Firebase Console, proyecto magoguia. Verificar que exista el proyecto y la app web.
2. Authentication > Sign-in method: Google habilitado; correo/contraseña si se desea conservar.
3. Authentication > Settings > Authorized domains: nachomartinez1996.github.io. No incluir la ruta /magodelostours/.
4. Firestore Database > Rules: comparar y publicar firestore.rules del repositorio. Nunca activar acceso público global. Si las reglas de prueba caducaron, publicar reglas específicas.
5. Probar Google en una ventana normal y revisar el mensaje de error exacto. auth/unauthorized-domain apunta a dominios; auth/operation-not-allowed al proveedor; auth/popup-blocked al navegador.
6. Verificar que la cuenta administrativa configurada coincida con el email de la sesión. No cambiarla sin comprobar el UID real.
7. Probar con cuentas de prueba y datos de prueba, preferentemente Firebase Emulator; no crear reservas reales desde pruebas.
8. Revisar los correos históricos guardados en ranking público; las reglas anteriores no los eliminan.

## Pasarelas
El sitio es estático. La opción actual es transferencia/enlace externo y confirmación manual.
Para automatizar: elegir proveedor, definir importe y moneda de seña y política de cancelación; implementar endpoint autenticado que crea la orden a partir de precios confiables, backend con secreto en entorno privado, webhook firmado y verificación del pago por API del proveedor. Validar importe, moneda, reserva y estado; registrar identificador de pago único y confirmar cupos con una transacción idempotente. Resolver el caso en que se reciba pago pero no queden cupos antes de habilitar cobros. No colocar credenciales privadas en GitHub ni confirmar desde la URL de retorno. Primero probar sandbox. No se implementan cargos, reintegros o notificaciones reales hasta definir el proveedor.
