# Hoja de ruta PWA — magodelostours

## 13/12/2026
- [x] Guía común, comprobación estática y versión visible corregida.
- Evidencia de código y alcance: Controles de autenticación, formularios y reservas existentes; diseñar respaldo administrativo de Firestore con autorización y alcance explícito, no exportar indiscriminadamente datos de clientes.
- [ ] Confirmar CI y pruebas reales (offline, actualización pospuesta, accesibilidad móvil, copia/restauración).
- [ ] Revisar continuidad de borradores y feedback de errores según cada flujo; no reemplazar módulos propios sin pruebas.
- [ ] Registrar evidencia antes de marcar tareas verificadas.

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
