# Hoja de ruta PWA — magodelostours

## Revisión PWA del 13/12/2026 · 2.2.18

- [x] El administrador puede comparar el respaldo con reservas y agenda del servidor. Solo se crean pendientes faltantes sin cuenta, salida ni seña, con pago manual y hasta 400 por transacción. Los mensajes y la cantidad de personas se recuperan en la pestaña. Se restringió la escritura de sugerencias en las reglas propuestas.
- [x] Pruebas locales con datos ficticios. Exportación de 100 reservas ficticias, conciliación, cupos y conflictos. El emulador verificó identidad, sugerencias, autorización y cancelación de todo el lote cuando una reserva ya existe.
- [x] Guía común v1.1, versión visible, caché y novedades comprobadas. En Chromium se probaron los tres temas, la copia de enlace e invitación, los enlaces de contacto sin envío, teclado y foco del diálogo, reapertura sin red y actualización fallida y pospuesta.
- [ ] Instalar en Android e iOS y validar orientación, zoom, lector de pantalla, compartir y apertura de canales externos. Conciliar manualmente pagos, cuentas, salidas y discrepancias. Las reglas propuestas requieren revisión antes de publicarlas.

Los resultados corresponden a la rama de trabajo. La revisión no modifica las reglas ni los datos de producción.

## Antecedentes del 13/12/2026
- [x] Guía común, comprobación estática y versión visible corregida.
- Evidencia de código y alcance: Controles de autenticación, formularios y reservas existentes; diseñar respaldo administrativo de Firestore con autorización y alcance explícito, no exportar indiscriminadamente datos de clientes.

## Corrección 2.2.14
- Diagnóstico de CI: Mi perfil desbordaba 136 px en pantalla de 390 px.
- Ajuste de grillas y controles de autenticación sin ocultar contenido; prueba ampliada a registro e ingreso.
- Pendiente confirmar CI de la revisión y despliegue.

## Corrección 2.2.15
- El perfil pasó las comprobaciones de 390 px; la prueba continuó hasta detectar Contacto a 320 px. Se ajustaron sus columnas y el texto de enlaces. Pendiente confirmar la ejecución completa.

## 2.2.17 — Respaldo administrativo de reservas
- Exportación JSON exclusivamente desde el panel autorizado, confirmación y lectura directa del servidor; incluye datos personales, nunca credenciales ni campos desconocidos.
- No modifica Firebase, reservas, pagos ni cupos. No incluye restauración, que requiere conciliación de cupos y control de conflictos.
- Prueba de 100 reservas ficticias con filtros activos, cancelación y descarga incorporada; verificar CI.
