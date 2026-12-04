# Plan de pruebas manuales — InvestiTrack AI

Fecha: 4 de diciembre de 2026. URL: https://investitrack-ai.northcentralus.cloudapp.azure.com

**Estado:** plan preparado; no certifica que las pruebas hayan pasado. La candidata integrada no está desplegada. Todavía no se han preparado las seis cuentas ni los registros sintéticos necesarios. No usar documentos institucionales sensibles para estas pruebas. Obtener las credenciales de QA por un canal privado acordado con el administrador; no escribirlas aquí ni en capturas.

En cada caso registrar **observado**, **estado** (pendiente/aprobado/fallido/bloqueado), **evidencia** y **severidad** (crítica/alta/media/baja). Usar únicamente cuentas y registros sintéticos identificados como QA. Si falta un botón o un dato previo, registrar bloqueado y no asumir que la operación pasó. Las rutas y botones pueden variar en la versión pública actual.

## Administrador

| ID | Pantalla y pasos / datos | Resultado esperado | Observado | Estado | Evidencia | Severidad |
|---|---|---|---|---|---|---|
| ADM-01 | Iniciar sesión con cuenta QA de administrador; abrir **Usuarios**. | Acceso y lista autorizada; sin opciones duplicadas. | — | Pendiente | — | — |
| ADM-02 | En **Usuarios**, crear usuario sintético con un solo rol; guardar y buscarlo. | Cuenta creada con el rol seleccionado y sin capturar UUID. | — | Pendiente | — | — |
| ADM-03 | Abrir la cuenta sintética; modificar datos, desactivar y reactivar. | Cambios persistentes; desactivada no puede iniciar sesión. | — | Pendiente | — | — |
| ADM-04 | Con entorno y cuentas de prueba apropiados, comprobar eliminación si existe y protección del último administrador sin eliminar cuentas reales. | Operación segura o ausencia documentada; último administrador protegido. | — | Pendiente | — | — |

## Investigador

| ID | Pantalla y pasos / datos | Resultado esperado | Observado | Estado | Evidencia | Severidad |
|---|---|---|---|---|---|---|
| INV-01 | **Mis propuestas** → crear; introducir título «QA final - propuesta sintética», resumen y campos obligatorios; guardar borrador. | Borrador visible y datos conservados al abrirlo. | — | Pendiente | — | — |
| INV-02 | Abrir el borrador, completar los campos requeridos y pulsar enviar. | Propuesta enviada para revisión del coordinador. | — | Pendiente | — | — |
| INV-03 | **Mis proyectos** → abrir proyecto sintético aprobado; revisar integrantes, actividades e hitos; crear actividad de prueba si el permiso lo permite. | Proyecto correcto; navegación contextual sin captura manual de UUID. | — | Pendiente | — | — |
| INV-04 | Abrir **Documentos** o **Evidencias**, seleccionar proyecto y contexto autorizado; intentar adjuntar un archivo sintético admitido. | El selector muestra nombres autorizados y la carga sigue el flujo previsto. El límite y la protección de la URL firmada requieren prueba técnica separada. | — | Pendiente | — | — |

## Coordinador

| ID | Pantalla y pasos / datos | Resultado esperado | Observado | Estado | Evidencia | Severidad |
|---|---|---|---|---|---|---|
| COO-01 | **Propuestas recibidas** → abrir la propuesta QA; revisar información y solicitar correcciones con motivo. | El investigador ve el motivo y puede corregir y reenviar. | — | Pendiente | — | — |
| COO-02 | Abrir la propuesta QA reenviada; iniciar revisión y aprobar sin dictamen previo. | Aprobación registrada por coordinador autorizado; exactamente un proyecto generado, también tras recargar. | — | Pendiente | — | — |
| COO-03 | **Proyectos supervisados** y **Evaluaciones y decisiones** → abrir resultados de la evidencia QA. | Se muestran únicamente resultados autorizados y sus datos reales. | — | Pendiente | — | — |

## Evaluador

| ID | Pantalla y pasos / datos | Resultado esperado | Observado | Estado | Evidencia | Severidad |
|---|---|---|---|---|---|---|
| EVA-01 | **Evidencias pendientes** → abrir una evidencia sintética asignada; registrar calificación y observaciones y guardar/enviar. | Evaluación persistente y visible en historial autorizado. | — | Pendiente | — | — |
| EVA-02 | Intentar aprobar la propuesta inicial desde la interfaz o una ruta histórica con cuenta de evaluador. | El servidor deniega la decisión no autorizada. | — | Pendiente | — | — |

## Estudiante

| ID | Pantalla y pasos / datos | Resultado esperado | Observado | Estado | Evidencia | Severidad |
|---|---|---|---|---|---|---|
| EST-01 | **Mis proyectos** y **Mis actividades** → abrir la actividad QA asignada. | Solo se ven proyectos y actividades autorizados. | — | Pendiente | — | — |
| EST-02 | **Entregar evidencias** → elegir proyecto y actividad QA, introducir título y adjuntar archivo sintético; enviar. | Entrega registrada y visible en **Mis entregas**, sin UUID manual. | — | Pendiente | — | — |
| EST-03 | Abrir **Mis calificaciones** y **Correcciones solicitadas** después de EVA-01. | Se ven la calificación y observaciones propias; no las de otro estudiante. | — | Pendiente | — | — |

## Auditor

| ID | Pantalla y pasos / datos | Resultado esperado | Observado | Estado | Evidencia | Severidad |
|---|---|---|---|---|---|---|
| AUD-01 | **Auditoría** → filtrar por evento y fechas del flujo QA; abrir detalle. | Trazabilidad real con filtros y selectores autorizados. | — | Pendiente | — | — |
| AUD-02 | Intentar una operación de escritura con la cuenta auditora. | El servidor la deniega cuando el rol no tiene permiso. | — | Pendiente | — | — |

## Asistente, documentos y seguridad

| ID | Pantalla y pasos / datos | Resultado esperado | Observado | Estado | Evidencia | Severidad |
|---|---|---|---|---|---|---|
| RAG-01 | Solo después de habilitar y verificar el pipeline: cargar PDF, DOCX y TXT sintéticos con un dato exclusivo; esperar estado procesado. | Cada archivo autorizado se extrae e indexa realmente. | — | Bloqueado | — | — |
| RAG-02 | **Asistente IA** → nueva conversación; preguntar por el dato exclusivo y abrir la referencia. | Respuesta real sustentada en fragmento y ubicación verificables; distinguir fuentes consultadas de citas utilizadas. | — | Bloqueado | — | — |
| SEC-01 | Con otra cuenta sin acceso, intentar abrir la conversación y el documento QA cambiando la URL; repetir tras revocar acceso. | Acceso denegado y contenido privado no recuperado. | — | Pendiente | — | — |
| SEC-02 | En entorno controlado, intentar archivos de 49 999 999, 50 000 000 y 50 000 001 bytes, contenido corrupto y carga directa manipulada. | Los dos primeros respetan el límite; el último y las manipulaciones se rechazan sin almacenar contenido no autorizado. Registrar medición técnica. | — | Bloqueado | — | — |

## Reportar un error

Anotar ID, fecha, rol, URL sin tokens ni parámetros sensibles, descripción, pasos numerados, datos sintéticos usados, resultado esperado y observado, severidad y captura sin credenciales ni información privada. No publicar contraseñas, tokens ni documentos institucionales.
