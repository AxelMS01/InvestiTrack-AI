# RAG: avance y estado de integración

Fecha: 2026-12-03. Rama `feature/rag-pipeline`, basada en `origin/deploy/azure` `1402d6f` después de consultar el remoto. Este trabajo está **incompleto y no está listo para desplegar**. No se ha demostrado el criterio de finalización integral.

## Cambios realizados

- Se añadió un núcleo experimental de extracción pasiva para PDF, DOCX y TXT UTF-8 en `infra/text-extractor/extraction.py`. Produce segmentos compatibles con el contrato existente, con página para PDF y sección para los otros formatos. Rechaza texto vacío, entrada demasiado grande y contenedores DOCX peligrosos o corruptos. No ejecuta macros.
- `document-service` acepta archivos `.txt` de tipo `text/plain`, no vacíos, UTF-8 y sin caracteres de control salvo tabulador y saltos de línea. El límite de carga existente continúa en 50 MiB. Este cambio amplía un contrato compartido: la interfaz actual todavía debe aceptar TXT y CODEX B debe integrarlo.
- No hay migraciones ni cambios en nombres de eventos o endpoints. El resto de archivos modificados son pruebas y documentación; revisar `git diff` o el historial de esta rama para la lista exacta y los commits.

## Arquitectura existente y trabajo pendiente

Document Service publica eventos mediante outbox en `invesctictrack.domain`, con rutas `document.<EventType>.v1`. Un escáner existente consume los eventos de carga y reporta el resultado. Una exploración limpia crea un trabajo de extracción y emite `DocumentScanPassed`; una extracción confirmada persiste su referencia y emite `DocumentTextExtracted`. Sus endpoints internos y la validación de fuentes ya existen. AI Service valida acceso y versiones actuales, pero sus citas usan actualmente un fragmento genérico.

No se han implementado los consumidores de extracción e indexación, sus colas y colas de error, provisión de credenciales, reintentos, ni reprocesamiento de pendientes. El núcleo nuevo no está conectado a RabbitMQ ni MinIO y no se ejecuta en producción. Se requiere limitar tiempo y memoria del proceso aislado: los límites de tamaño de entrada y texto no garantizan por sí solos un límite de memoria frente a PDFs complejos. El uso de `pypdf` requiere declarar una dependencia versionada y evaluarla en el entorno de ejecución. El consumo de recursos de Azure no se ha medido.

Faltan persistencia y recuperación de fragmentos, invalidación de versiones, citas con fragmento y ubicación reales, defensas frente a instrucciones en documentos y comunicación de estados pendientes. Los permisos existentes deben comprobarse de nuevo antes de entregar fragmentos al modelo y al reutilizar respuestas o abrir referencias. No se ha probado la revocación ni el aislamiento extremo a extremo de esta solución.

## Verificación efectuada

- `python -m unittest -v test_extraction`: cuatro pruebas aprobadas con `pypdf` ya disponible en una carpeta temporal; PDF sintético con página, DOCX, TXT y errores básicos. No se probó ejecución como servicio ni límites de tiempo/memoria.
- `mvn.cmd -B -Dtest=FileRulesTests test` en `Backend/document-service`: tres pruebas aprobadas.
- No se ejecutaron pruebas integrales, CI completa ni llamadas a Gemini. No hay evidencia de carga → antivirus → extracción → indexación → recuperación → respuesta con cita, ni de denegación a otro usuario.

## Riesgos y recuperación

No desplegar esta rama en su estado actual. Antes de integrar, completar consumidores y aprovisionamiento de identidades, indexación real, autorización y citas; acordar el contrato TXT con CODEX B; ejecutar las pruebas integrales solicitadas con datos sintéticos y medir recursos. Para una futura migración o despliegue autorizado, respaldar juntos las bases de datos, objetos privados y configuración; conservar los archivos Compose de producción y el perfil `document-scan`. No se ha hecho push, merge, despliegue ni cambio de configuración de Azure. No se han modificado datos ni volúmenes de producción.
