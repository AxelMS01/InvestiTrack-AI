# Rediseño funcional: avance y riesgos de integración

Estado: **incompleto; no listo para desplegar**. Base: `origin/deploy/azure` en `1402d6f`; rama `feature/functional-redesign`, worktree `.functional-redesign`. No se han aplicado migraciones ni cambios a producción.

## Cambios realizados

- Propuestas: el coordinador puede iniciar la revisión y tomar la decisión sin asignaciones ni dictámenes previos. Se conserva la transición `UNDER_REVIEW`, el control de versión, el bloqueo de concurrencia, la decisión, el snapshot, el evento `ProposalApproved` y la referencia idempotente del proyecto. Un participante de la propuesta no puede decidir sobre ella. Rechazo y solicitud de cambios exigen motivo no vacío en el backend.
- La ficha institucional muestra resumen, problema, metodología, resultados y duración ya guardados. Una propuesta aprobada sin referencia de proyecto indica que la generación sigue pendiente; el enlace al proyecto solo aparece cuando existe la referencia.
- Se retiraron del menú del administrador el acceso duplicado a Preferencias y del menú del investigador el acceso global a Hitos; las rutas y funciones permanecen disponibles, y Hitos sigue accesible desde el proyecto.
- Se añadió cobertura de API para devolución, reenvío y aprobación sin evaluador, motivo obligatorio y prohibición de decisión propia. Esta cobertura no sustituye una prueba integral del sistema.

## Contratos y archivos compartidos

`POST /api/v1/proposals/{id}/transitions` mantiene su formato. Cambia la regla: ya no devuelve `EVALUATOR_REQUIRED` ni `EVALUATIONS_INCOMPLETE` al revisar o decidir; puede devolver `SELF_DECISION_FORBIDDEN` (403) o `DECISION_REASON_REQUIRED` (422). No se modificaron los eventos, snapshot, esquema de base de datos, Document Service, Identity, RAG, rutas de carga ni configuración de infraestructura. Coordinar esta diferencia funcional con CODEX A antes de integrar.

Archivos de implementación: `Backend/proposal-service/src/main/java/com/example/proposalservice/application/ProposalApplicationService.java`, `front/src/features/proposals/institutional-pages.tsx`, `front/src/features/dashboard/navigation.ts`. Prueba: `Backend/proposal-service/src/test/java/com/example/proposalservice/api/ProposalApiTests.java`.

## Hallazgos y pendientes

Los hallazgos proceden de inspección de código, no de reproducción completa en navegador. No se declara corregido ningún BUG de Nathan sin prueba funcional. El frontend y los endpoints históricos todavía permiten asignaciones y evaluaciones de propuestas; falta separar completamente esa responsabilidad y conservar su consulta histórica. La interfaz existente aún contiene formularios de identificadores en documentos, proyectos y reportes. No se ha implementado la carga contextual de evidencias, la validación uniforme de 50 MiB (52 428 800 bytes), ni la protección de cargas directas; actualmente Document Service y escáner tienen por defecto 52 428 800 bytes, pero se observaron otros límites y flujos distintos. No se ha ampliado el formulario institucional ni el modelo persistente de propuesta. Faltan resultados de evaluación de evidencias para los roles solicitados, eliminación segura de cuentas, sincronización de rol único en todas las vías de Identity/Keycloak y auditoría de cuentas ambiguas. Las funciones de proyecto y evidencias deben validarse con permisos reales. No hay una prueba integral de los 27 pasos, ni regresión de IA, ni CI verificada.

Los roles y flujo objetivo son los indicados por el propietario: administrador gestiona cuentas; investigador propone y dirige; coordinador decide y supervisa; evaluador revisa evidencias; estudiante entrega y consulta resultados; auditor consulta trazabilidad. El flujo completo todavía no está implementado. No se han inspeccionado datos de producción ni se ha resuelto ningún conflicto de roles existentes.

## Validación y despliegue

`git diff --check`: sin errores. Las pruebas de backend y frontend se documentarán con su resultado real al concluir; no inferir éxito por haberse iniciado. No se ejecutó la batería completa, integración de extremo a extremo, ni CI. No integrar ni desplegar esta rama hasta completar los pendientes de seguridad, funcionalidad y pruebas, revisar contratos con CODEX A y obtener autorización explícita.

Para un despliegue posterior autorizado: revisar diferencias y migraciones compatibles, registrar versiones exactas, respaldar y verificar restauración de PostgreSQL y objetos MinIO, y mantener las configuraciones y volúmenes existentes. Ante un fallo, detener el despliegue y volver a las imágenes y revisión previas; restaurar respaldos solamente con un procedimiento aprobado y tras evaluar las escrituras ocurridas desde el respaldo. No se han creado ni probado respaldos en esta tarea.
