# Informe de integración final — 4 de diciembre de 2026

## Incidencia posterior: carga máxima

**Resuelta posteriormente:** CI aprobó el commit de fusión `b6da6db79852312201710ab97d69e1fd8d534768`, que fue desplegado en Azure. Un PDF sintético de 50 000 000 bytes cargado por HTTPS alcanzó CLEAN, SUCCEEDED e INDEXED. Una solicitud directa de 50 000 001 bytes recibió 413; una carga menor se aceptó, el tamaño manipulado recibió 413 y la reutilización recibió 409. Tras la prueba interna se retiró el límite temporal de 5 MB. Se mantuvieron las imágenes anteriores como `investitrack-recovery/api-gateway:pre-memory-fix-20261204` y `investitrack-recovery/document-service:pre-memory-fix-20261204`. Los párrafos siguientes describen el incidente y la mitigación anteriores.

Un navegador automatizado inició sesión con las seis cuentas sintéticas y recibió 200 de `/api/v1/me` en cada una. Los recorridos completos de cada rol y la revisión de credenciales históricas de sistemas externos siguen pendientes.

Una prueba sintética posterior de 50 000 000 bytes en Azure provocó errores de memoria en Document Service y en el gateway; no se completó la carga. Como mitigación, el proxy público limita temporalmente las solicitudes de contenido documental a **5 000 000 bytes** y respondió 413 a una declaración superior. La configuración previa se guardó en `/home/azureuser/.investitrack-backups/pre-final-20261204T074339Z/nginx-before-memory-mitigation.conf`. Esta medida cambia temporalmente el límite efectivo y prevalece sobre cualquier indicación anterior de disponibilidad de 50 MB. Se requiere corregir y validar el procesamiento antes de retirarla.

Una consulta de 64 pares de roles y bases de PostgreSQL en Azure no encontró permisos de conexión a bases ajenas entre las ocho cuentas examinadas. El gateway mantiene notificaciones deshabilitadas. La comparación de 29 valores sensibles activos con valores de 21 versiones históricas de nueve archivos de configuración locales no encontró coincidencias; no es una auditoría completa de todos los secretos o sistemas externos.

La corrección local transmite la carga en bloques y valida un archivo temporal en memoria limitada antes de guardarlo. Pasaron las suites locales del gateway y Document Service y una prueba con MinIO y PostgreSQL reales, archivo de 50 000 000 bytes y contenedor de prueba limitado a 640 MiB. El despliegue y la repetición integral en Azure siguen pendientes hasta que CI apruebe el commit correspondiente.

## Estado desplegado y validado posteriormente

La versión `356b86cd6f42695cddf5aeb6fb543390514f9355` está desplegada en https://investitrack-ai.northcentralus.cloudapp.azure.com. CI aprobó ese commit exacto, incluido el reintento del trabajo de identidad tras un HTTP 429 de Maven. Los apartados históricos de este informe describen el estado anterior a este despliegue y no el estado actual.

Las 17 unidades Compose de larga duración están sanas. La carga usa un canal autenticado con máximo de 50 000 000 bytes y no entrega nuevas URLs de escritura; el proxy deniega escrituras públicas directas en el bucket. En pruebas aisladas se aceptaron 49 999 999 y 50 000 000 bytes y se rechazaron 50 000 001; MinIO y PostgreSQL reales locales comprobaron el caso igual y una longitud manipulada. En Azure, con datos sintéticos, se comprobó rechazo de tamaño manipulado, usuario ajeno y repetición, y un documento llegó a CLEAN, extracción correcta e INDEXED. Gemini respondió al dato sintético con una referencia autorizada; otro usuario no pudo recuperar el documento ni la conversación. No se probó en Azure una transferencia real de 50 MB exactos.

Se verificó el inicio de sesión de las seis cuentas de rol único y se prepararon una propuesta enviada, otra aprobada, un proyecto aprobado y una actividad por las API normales. El coordinador consultó el proyecto y un estudiante no miembro recibió 404. Las credenciales se guardaron en el archivo privado indicado en `QA_FINAL_TEST_PLAN.md`. Las pruebas manuales de navegador y los demás recorridos funcionales siguen pendientes; no se certifican aquí.

Hay respaldos protegidos en `/home/azureuser/.investitrack-backups/pre-final-20261204T074339Z`, imágenes anteriores conservadas y bases restauradas en PostgreSQL aislado. La recuperación completa de MinIO, RabbitMQ y la aplicación no se ensayó. Permanecen dos mensajes preexistentes en `audit.failed-events`, sin alterar. El despliegue automático sigue inactivo.

En la comprobación final había 2,7 GiB de memoria disponible, 61 MiB de swap en uso y 99 GiB libres en disco. Las colas de extracción e indexación tenían cero mensajes y un consumidor cada una; sus colas de fallo estaban vacías. Dos muestras instantáneas de `docker stats` mostraron aproximadamente 86–88 % de CPU para RabbitMQ, aunque `docker top` mostró 0,2 % acumulado para su proceso; conviene vigilar su evolución durante QA sin inferir carga sostenida a partir de estas muestras.

## Actualización de carga de 50 MB

El propietario aclaró el límite exacto: **50 000 000 bytes por archivo**. Se preparó una carga autenticada mediante Document Service, sin entregar nuevas URLs de escritura; se verifica propietario, contexto, longitud, SHA-256 y formato antes de almacenar. Las sesiones se limitan por usuario, la transferencia se limita en concurrencia y las sesiones antiguas se limpian con una migración aditiva V2. El proxy propuesto deniega la escritura pública directa en el bucket. Estos cambios aún no se han desplegado.

En pruebas locales, Document Service y Gateway pasaron sus suites, incluyendo límites, tamaño manipulado, usuario ajeno, repetición y limpieza. Un MinIO y PostgreSQL temporales almacenaron un archivo de 50 000 000 bytes y rechazaron una longitud manipulada sin crear objeto. Nginx interno aislado aceptó 49 999 999 y 50 000 000 bytes y rechazó 50 000 001 con 413; el upstream de esa prueba era simulado. Las pruebas no sustituyen un recorrido completo con todos los componentes y permisos reales. Los límites anteriores de 50 MiB en registros históricos quedan superados por esta aclaración.

## Veredicto

**No se ha desplegado la candidata ni se ha demostrado el criterio de aceptación integral.** La aplicación existente responde públicamente y sus contenedores principales informan salud, pero eso no demuestra los recorridos autenticados, la integridad del flujo institucional o RAG. La carga directa tiene un riesgo de consumo de almacenamiento que debe resolverse y probarse antes de habilitar la nueva versión. El plan de QA es un borrador operativo; no existen aún cuentas ni datos de demostración preparados por esta intervención.

## Versiones e integración

- Producción observada por SSH: `df411c8477b80677a335344fee53798bae8ecb54`, rama `deploy/azure` sin cambios rastreados informados. No se modificó el código ni la configuración de producción en esta intervención.
- `origin/deploy/azure`: `9a443f8`, no desplegado en la VM al inspeccionarla. Las PR anteriores #8 (funcional) y #9 (RAG inicial) ya están integradas en esta referencia.
- Candidata local: `integration/final-release`, merge `a2efea8ac168fd3ea08503ead6c6f211c836ae5d`, integra `feature/functional-redesign` (`fdc1a00`) y `feature/rag-pipeline` (`2a8fd15`) sin conflictos. El merge incluye el código RAG `04ef798` y los selectores `fdc1a00`; no se duplicaron los commits ya integrados.
- Rama candidata publicada y [PR #10](https://github.com/AxelMS01/InvestiTrack-AI/pull/10) abierto en borrador hacia `deploy/azure`. La CI del commit `37cab30` estaba en curso al registrar esta actualización; consultar el PR para el resultado y el commit exacto. No se ha actualizado `deploy/azure` ni aplicado una migración en Azure.

## Pruebas de la candidata

- Frontend: typecheck, lint y build aprobados; Vitest 152 pruebas aprobadas. El build advierte de un bundle superior a 500 kB.
- AI Service: 15 pruebas aprobadas, incluida búsqueda e idempotencia con PostgreSQL 16 temporal y Document Service simulado. El esquema se aplicó dos veces en una base vacía temporal; esto no verifica todos los datos y permisos de producción.
- Extractor: imagen construida y siete pruebas aprobadas en contenedor sin red; dependencias externas simuladas. Compose base más overlay Azure y perfil `document-scan`: `config --quiet` aprobado con valores sintéticos. Keycloak: tres pruebas de configuración aprobadas.
- Gateway: 159 pruebas aprobadas; Proposal: 34; Project: 35; Document: 28; Report: 22; Audit: 22; Identity: suite aprobada. Las suites usaron bases temporales y dependencias simuladas según su configuración; no sustituyen pruebas integrales.
- Verificador heurístico de secretos: 609 archivos rastreados y ninguna coincidencia; no es una auditoría exhaustiva de historial, imágenes o credenciales.
- No se han ejecutado aquí los recorridos autenticados por rol, el flujo institucional completo, ni la prueba integral de RAG y sus controles de aislamiento, revocación y versiones en Azure.

## Estado observado en Azure

HTTPS principal 200; HTTP 301 a HTTPS; descubrimiento OIDC 200. Certificado válido hasta 3 de marzo de 2027 UTC. Nginx pasó `nginx -t`. AI, gateway, auditoría, ClamAV, escáner, Document, frontend, Identity, Keycloak, MinIO, Nginx, PostgreSQL, Project, Proposal, RabbitMQ y Report informaron `healthy`; inicializadores de Identity y MinIO terminaron con código 0. El extractor no está desplegado; las colas RAG consultadas no aparecieron en la lista. No se comprobó funcionalmente cada servicio mediante sesión autenticada en esta intervención.

Muestra puntual: 7,7 GiB RAM total, 2,8 GiB disponible; swap 154 MiB de 4 GiB; raíz 100 GiB libres de 123 GiB; carga 0,34/0,75/0,77. ClamAV consumía alrededor de 948 MiB y AI 370 MiB. El temporizador de autodespliegue estaba inactivo; el último servicio automático falló al detenerse ante un cambio de infraestructura que exigía revisión. No se halló `pending.json` en las rutas inspeccionadas, lo cual no descarta otras ubicaciones.

## Bloqueos y pendientes

- La URL prefirmada PUT no vincula el tamaño declarado y el proxy tiene `client_max_body_size 55m`; el rechazo posterior no evita almacenar más de lo declarado. Debe establecerse un límite efectivo de 52 428 800 bytes y probar cargas manipuladas, repetición y protección de recursos antes de liberar el flujo. No se ha aplicado una corrección apresurada ni se ha deshabilitado un control existente.
- Falta configurar y probar el cliente extractor y scopes en el realm persistente, verificar colas y bindings, respaldar datos actuales, desplegar y observar el pipeline real y Gemini con contenido sintético. Las fuentes enviadas al modelo son fuentes consultadas; no hay prueba de que todas sean citas realmente utilizadas.
- La aprobación por coordinador y selectores están implementados parcialmente; no se han demostrado creación única de proyecto, evidencia, calificación y trazabilidad de extremo a extremo. Permanecen pendientes los recorridos y verificaciones de rol único, baja de cuentas, aislamiento y eliminación de UUID manuales en todas las pantallas.
- No se prepararon cuentas QA ni registros sintéticos en producción. Consultar `QA_FINAL_TEST_PLAN.md` para los casos y registrar resultados reales.

## Respaldo y recuperación

No se creó un respaldo nuevo ni se cambiaron imágenes de producción en esta intervención. Los informes anteriores registran respaldos y etiquetas anteriores; su existencia actual, integridad y adecuación para esta candidata no se han revalidado. Antes de cualquier despliegue: registrar imágenes e identificar datos actuales; crear un respaldo nuevo protegido y verificado de bases, configuración y objetos bajo una ventana de consistencia adecuada; probar restauración aislada según proceda; conservar las imágenes anteriores. No restaurar bases sobre datos activos sin evaluar escrituras posteriores y obtener autorización específica. No reactivar autodespliegue.
