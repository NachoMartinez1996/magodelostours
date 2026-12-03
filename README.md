# El Mago de los Tours — Rosario a la Carta

PWA turística y educativa de Rosario. HTML, CSS, JavaScript y Firebase. Publicación mediante GitHub Pages desde main.

## Versión 2.0 — primera etapa
- Navegación común entre portal turístico y juegos.
- Autenticación única: el panel de gestión utiliza la sesión de Mi cuenta. La autorización real depende de las reglas de Firestore.
- Las solicitudes no descuentan cupos. Registrar una seña manualmente confirma la reserva y actualiza cupos en una transacción, con protección contra repetición. Reservas privadas sin agenda no descuentan cupos.
- Los documentos históricos con seña recibida no se vuelven a contar: revisar manualmente los cupos históricos.
- payment-service.js centraliza la confirmación manual. Para una futura pasarela (Mercado Pago, PayPal u otra), usar un backend que verifique notificaciones firmadas, importe, moneda, identidad e idempotencia antes de ejecutar la transacción. Nunca confiar en una confirmación del navegador ni guardar secretos en GitHub Pages.
- Las reglas del repositorio deben publicarse por separado en Firebase Console. GitHub Pages no publica reglas ni migra datos. Revisar los correos en documentos históricos del ranking y eliminar esos campos antes de relanzar.
- El service worker 2.0.0 separa rutas, precarga imágenes de memoria y excluye tráfico externo; fotografías de catálogo se guardan al visitar, no se garantiza su disponibilidad completa todavía.

## Verificación manual
1. Entrar a Mi cuenta con un usuario normal y comprobar que no aparece Gestión; entrar directamente a admin.html sin perder la sesión.
2. Entrar con la cuenta administrativa y navegar sus secciones.
3. Crear una salida de prueba de 5 cupos; solicitar 2 lugares y verificar que sigue teniendo 5. Registrar la seña: quedan 3. Repetir: siguen 3. Probar una solicitud de 4 y comprobar rechazo.
4. Abrir administración y volver al inicio sin conexión; comprobar que no se intercambian las páginas. Verificar ambas modalidades de juego offline.
5. Comprobar en móvil y escritorio; medir rendimiento y ejecutar pruebas de reglas en Firebase Emulator antes de difusión pública.

## 2.1.0
Catálogo y tarifas en siteConfig/catalog y siteConfig/rates; los originales sirven de respaldo hasta la primera edición. Ocultar controla visibilidad, no privacidad: el documento de catálogo es público. No guardar datos privados allí. La PWA precarga fotos originales y conserva últimas lecturas públicas. Nuevas fotos remotas no garantizan disponibilidad offline. Google necesita proveedor habilitado y dominio autorizado nachomartinez1996.github.io; no se cambió el proyecto Firebase.

## 2.1.1
Cancelaciones y reprogramaciones administrativas transaccionales. Señas históricas sin capacityCounted requieren revisión manual. No se hacen reintegros ni cobros automáticos; al reprogramar se conserva el precio previo. Ocultar salidas en vez de eliminarlas conserva referencias históricas. La edición de salidas conserva los cupos actuales. Para pedidos sin conexión se guarda una copia local; el reenvío automático sigue pendiente.

### Herramientas de calidad
- `node tests/reservations.mjs`: pruebas de reglas de negocio.
- `node tests/browser-smoke.mjs`: prueba local de navegador (requiere Playwright y Python; bloquea Firebase real).
- `python tools/optimize-photos.py`: informe de compresión (Pillow). Añadir `--apply` para reemplazar fotografías únicamente si disminuye su tamaño, conservando las rutas. El script no se ha ejecutado sobre las fotos todavía.
- `docs/FIREBASE-Y-PAGOS.md`: diagnóstico y preparación de pagos seguros.

## 2.1.2
Dos cuentas administrativas autorizadas en firebase-config.js y firestore.rules; ambas requieren correo verificado. Publicar las reglas en Firebase Console tras el despliegue.

## 2.2.0 — Navegación compacta
Reservas, catálogo, agenda, reseñas, sugerencias y usuarios administrativos: búsqueda, filtros, paginación (8 escritorio/4 móvil) y fichas plegables. Formularios plegables, selector móvil. Catálogo, agenda, reseñas, galería, reservas locales y perfil público paginados. Filtros locales sobre snapshots existentes; no son paginación de Firestore. No cambia lógica de reservas ni permisos. Se limpia el estado de listas privadas al cerrar sesión.

## 2.2.1
Filtros secundarios plegables y búsqueda siempre visible; fichas administrativas con fecha y estado, una sola abierta por listado, conservación de ficha abierta si se actualiza el snapshot. Pruebas de navegador con datos ficticios y sin conexión a Firebase real en tests/compact-browser.mjs.
