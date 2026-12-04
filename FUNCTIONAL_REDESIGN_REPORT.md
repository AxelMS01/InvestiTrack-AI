# Rediseño funcional: avance y riesgos de integración

**Actualización de integración:** `fdc1a00` está integrado en la candidata local `a2efea8`; frontend pasó 152 pruebas, typecheck, lint y build. Los recorridos integrales y el control de tamaño efectivo de la carga directa siguen pendientes. Véase `FINAL_RELEASE_REPORT.md`.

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


## Matriz de continuidad - 4 de diciembre de 2026

Estados: implementado y verificado (IV), implementado sin verificar integralmente (ISV), parcial (P), pendiente (PE). Esta matriz describe el estado observable en codigo y pruebas, no certifica funcionamiento integral en Azure.

| Requisito original | Estado | Evidencia y trabajo pendiente |
| --- | --- | --- |
| 1-3. Responsabilidad, base y aislamiento | P | La rama funcional conserva el trabajo anterior y se actualizo desde deploy/azure en 9a443f8; CODEX A conserva su worktree. La integracion final esta pendiente. |
| 4. Experiencia y ocultar identificadores | P | Se agregaron selectores autorizados de proyecto, propuesta, actividad e hito en puntos concretos; permanecen otros campos y vistas con UUID. |
| 5. Responsabilidades por rol | P | Coordinador ya decide sin requisito de dictamen previo. Los flujos historicos de propuesta siguen visibles y quedan cambios de autorizacion y evaluacion. |
| 6. Flujo completo de investigacion | P | La transicion de decision tiene prueba de API, pero no se ejecuto el flujo completo con servicios reales. |
| 7. Espacio por proyecto | P | Existen detalle, integrantes, actividades, hitos y avance; faltan integracion completa y verificaciones de evidencias, documentos y resultados. |
| 8. Eliminar captura manual de IDs | P | Eliminados en filtros documentales y de reportes, contexto de carga, asociaciones documentales e hito de actividad. Persisten campos para usuarios, documentos y otros en los seis roles. |
| 9. Evidencias y limite de 50 MiB | PE | Falta carga con titulo y archivo, asociacion automatica, progreso y pruebas de permisos. El PUT prefirmado puede almacenar mas bytes de los declarados antes de que completion rechace el objeto; la validacion posterior no evita el consumo de almacenamiento. No se modificaron los contratos documentales compartidos. |
| 10. Formulario ampliado de propuesta | PE | La ficha muestra varios campos existentes, pero faltan secciones, persistencia y vista previa completas y migraciones compatibles. |
| 11. Decision del coordinador | P | Implementada en Proposal Service la decision sin evaluacion previa, motivo obligatorio y bloqueo de decision propia; 34 pruebas del servicio pasaron. Falta separar todas las interfaces y verificar el flujo real de extremo a extremo. |
| 12. Proyecto generado | P | La interfaz solo enlaza el proyecto cuando hay referencia y comunica generacion pendiente; no hay prueba integral de creacion asincrona unica. |
| 13-14. Evaluacion de evidencias y resultados | PE | El flujo completo de rubricas, persistencia y visualizacion para coordinador, investigador y estudiante no se ha demostrado con servicios reales. |
| 15. Un rol funcional | PE | La creacion valida un rol, pero faltan cambio atomico, persistencia, Keycloak, tokens anteriores y deteccion de cuentas ambiguas. No se ha reasignado ninguna cuenta. |
| 16. Eliminacion segura | PE | No se ha implementado y comprobado el ciclo completo, dependencias, sesiones, compensacion y proteccion del ultimo administrador. |
| 17. Errores de Nathan | P | Navegacion duplicada de Preferencias y Hitos retirada; se agrego mensaje de proyecto pendiente. Faltan reproduccion y verificacion individual de todos los errores, auditoria y vistas de evaluador y estudiante. |
| 18. UX general | P | Listas autorizadas y contexto en pantallas seleccionadas; faltan estados y pruebas responsive e institucionales. |
| 19. Pruebas obligatorias | PE | Frontend y Proposal Service se probaron previamente, pero faltan los 27 pasos integrales, limites de carga, aislamiento, fallos Keycloak y regresion completa de IA. |
| 20. Coordinacion con CODEX A | P | La rama se actualizo con los cambios RAG integrados. Los selectores reutilizan endpoints y no cambian eventos ni backend; Document Service, Identity y cargas directas siguen siendo contratos compartidos pendientes de coordinacion. |
| 21. Restricciones y recuperacion | P | No se modifico produccion en esta continuacion. Los respaldos anteriores se verificaron mediante listado y checksum, no restauracion. No activar autodeploy ni desplegar cambios incompletos. |
| 22. Prioridades P0-P2 | P | Selectores de IDs son avance parcial; carga segura, rol unico y autorizacion integral siguen pendientes. |
| 23. Entregables | P | Esta matriz identifica estado y contratos. Faltan el reporte de pruebas integrales, el inventario completo de cambios y la estrategia de despliegue final validada. |
| 24. Criterio final | PE | Aun no se puede afirmar que el flujo investigador-coordinador-proyecto-evidencia-evaluador funcione de forma integral y segura. |

Cambios locales de esta continuacion: `front/src/features/shared/entity-select.tsx` y su prueba; `front/src/features/documents/institutional-pages.tsx`, `front/src/features/projects/institutional-workspace.tsx`, `front/src/features/reports/institutional-pages.tsx`. Los selectores usan listas autenticadas y paginadas; la carga documental conserva el contexto proporcionado por la navegacion y lo valida consultando la entidad. No hay cambios a migraciones, endpoints, eventos, Identity, Document Service ni infraestructura. La consulta general de personas en Identity se limita a administrador y coordinador; habilitar nombres para investigador requiere una API de alcance adecuado, no permisos generales.

El informe anterior indicaba que la suite Java seguia en curso: posteriormente termino con 34 pruebas aprobadas. El frontend anterior paso 149 pruebas; los resultados de esta continuacion se registran separadamente al terminar sus comprobaciones. El build de produccion y las pruebas en Azure no deben confundirse con una prueba funcional autenticada.

Validacion local de esta continuacion: typecheck, lint y build correctos; Vitest 21 archivos y 151 pruebas correctas, incluidas dos pruebas nuevas de selectores. Se requiere verificar las pantallas con usuarios institucionales reales o sinteticos y sus permisos; no se ejecuto el flujo E2E ni pruebas de carga.
