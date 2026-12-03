# Resultados de validación SOA en Azure

## Implementación y pruebas de estabilización — 3 de diciembre de 2026

Se implementaron validaciones automáticas de contratos y regresiones de autenticación de servicio y eventos, sin modificar datos productivos. El SHA de producción sigue siendo `beca67b`; la candidata parte del merge `6fccba3` y sus cambios deben evaluarse con el SHA del commit local final, distinto al de producción. IA/RAG sigue deshabilitada y su integración está programada para el **4 de diciembre de 2026**, a cargo de Eduardo.

- `infra/verify_contracts.py` comprueba seis contratos, referencias locales, versionado, seguridad, respuestas, parámetros de ruta y correspondencia estática con controladores. Pasó con **161 operaciones y 0 errores**; `infra/test_verify_contracts.py` incluye casos negativos. No sustituye pruebas de compatibilidad semántica o de contratos desplegados.
- `Backend/identity-service/src/main/resources/openapi.json` documenta el endpoint de mantenimiento existente y su DTO sin publicar rutas nuevas. `docs/matriz-contratos-soa.md` recoge los 161 métodos.
- `.github/workflows/investitrack-ci.yml` valida PR a `main` y `deploy/azure`, push a esas ramas y a `fix/soa-compliance`; nuevo job `quality` verifica contratos, pruebas Python, escaneo de secretos y ambos Compose con credenciales sintéticas. El check agregado exige `quality`; YAML y Compose se validaron localmente, pero el nuevo SHA aún no ha pasado CI remoto.
- `infra/verify-secrets.py` detecta además patrones de tokens de GitHub; sus pruebas incluyen muestras sintéticas. El último escaneo revisó 550 archivos rastreados y archivos nuevos visibles, sin coincidencias de los patrones cubiertos. No verifica todos los secretos ni el historial; rotación productiva y limpieza histórica siguen pendientes de autorización.
- `infra/azure/auto_deploy.py` permite importar sus pruebas en Windows sin `fcntl`, pero **rechaza ejecutar el desplegador antes de acceder al estado cuando no hay bloqueo POSIX**. La regresión comprueba el rechazo; en Linux se conserva `fcntl`.
- `Backend/audit-service/src/test/java/com/example/auditservice/IngestionUnitTests.java` comprueba que duplicados idénticos no se escriban de nuevo y que duplicados contradictorios y eventos malformados se rechacen. `MessagingTests` verifica ack después de ingesta y manejo de fallos, con mocks; no se tocaron los dos mensajes históricos de producción.
- `Backend/report-service/src/test/java/com/example/reportservice/infrastructure/WorkloadTokensTests.java` verifica `client_credentials`, caché de éxito y rechazo sin caché ante indisponibilidad mediante HTTP simulado, sin credenciales reales.

**Resultados reales:** suites completas de Gateway 159, Identity 33, Proposal 34, Project 35, Document 24, Report 24 y Audit 24: **333 pruebas exitosas**, 0 fallos, 0 errores y 0 omitidas. Las integraciones usaron PostgreSQL temporal aislado de Testcontainers y mocks donde corresponde; no se utilizó ninguna base existente. Frontend: typecheck, lint, **146 pruebas Vitest** y build exitosos. Python: **19 pruebas** exitosas (6 contratos/secretos, 10 Azure, 3 Keycloak). JSON de seis contratos, YAML del workflow y Compose base/overlay válidos. El build frontend emitió advertencias de anotaciones en dependencias y tamaño de un bloque, sin fallar. No se atribuyen estas pruebas al servidor productivo ni al CI remoto.

**Fallos iniciales corregidos:** un intento inicial de 7 pruebas `ProposalApiTests` terminó con errores de inicialización porque el sandbox no permitió acceder a Docker; se repitió con el permiso correspondiente y PostgreSQL temporal y pasó con 7/7. Luego pasaron las suites completas de los seis servicios y Gateway. Vitest inicialmente falló con `spawn EPERM` en el sandbox y pasó al repetirlo con la autorización del entorno. La suite Python inicialmente falló por permisos temporales y pasó al repetirla autorizadamente. No se utilizaron las bases productivas o `investitrack-final` como alternativa.

La puntuación continúa en **88/99 = 80/90 provisional**, con demostración pendiente: los mocks y pruebas aisladas fortalecen la evidencia, pero no sustituyen una prueba autenticada real entre servicios, ni verifican el alcance efectivo de tokens de producción, ni resuelven la vigencia de secretos históricos. Se intentó una comparación en memoria íntegramente dentro de la VM, sin revelar secretos, pero la revisión histórica `953fe06` no estaba disponible allí; no se pudo determinar si la contraseña histórica coincide con la actual. Antes, la revisión automática rechazó enviar una huella de la credencial a la VM por tratarse de material sensible; no se envió. La causa exacta de los dos eventos de auditoría permanece desconocida. Publicación, merge remoto, despliegue, rotación de credenciales y desconexión de Cloudflare requieren autorización específica.

## Actualización de cierre — 3 de diciembre de 2026

Esta sección actualiza la estimación y complementa la evidencia anterior; las cifras de la sección histórica no se borran. Se confirmó por `git ls-remote` que `origin/main` sigue en `953fe06`, `origin/deploy/azure` en `beca67b`, y por SSH que `/opt/investitrack` sigue en `deploy/azure`/`beca67b`. La candidata local conserva el merge `6fccba3`; **sus cambios actuales todavía no tienen commit ni CI propio**. No se repitió el merge, ni se hizo push o despliegue.

Axel, responsable del proyecto, **reportó** que probó el acceso desde dispositivos externos, la creación de cuentas y la desactivación de cuentas. Codex no ejecutó ni presenció esas pruebas en esta fase; solicitar fecha, evidencia y cuentas sintéticas al responsable si se requiere reproducibilidad.

| Criterio | Anterior | Nuevo provisional | Evidencia nueva y puntos recuperados | Pendiente |
|---|---:|---:|---|---|
| 1. Servicios | 15 | 15 | Evidencia previa de seis procesos independientes; +0 | Correlación exacta de imágenes con commit. |
| 2. Persistencia | 15 | 15 | Evidencia previa de 36 permisos y seis rechazos cruzados; +0 | Auditoría completa de consultas. |
| 3. Contratos | 6 | 12 | Seis contratos 1.0.0 y 161 operaciones contrastadas estáticamente con rutas y métodos; se documentó la operación de mantenimiento omitida en Identity; +6 | Contrastar los contratos realmente empaquetados y la semántica de todos los DTO y respuestas. |
| 4. Comunicación | 6 | 6 | Código, DNS y consumidores de RabbitMQ ya evidenciados; recuento sanitizado de logs actuales sin pruebas concluyentes de éxito o causa de fallo; +0 | Una llamada autenticada interservicio y entrega completa de evento; causa de dos mensajes fallidos. |
| 5. Entrada | 8 | 8 | Evidencia previa HTTPS/Gateway y prueba externa de puertos; +0 | Diferentes orígenes y reglas completas de red. |
| 6. Despliegue | 15 | 15 | Evidencia previa Compose y contenedores; +0 | Identidad exacta de cada imagen y reproducibilidad completa. |
| 7. Descubrimiento | 2 | 2 | Resolución previa desde Nginx; +0 | Resolución desde otros contenedores si se requiere. |
| 8. Errores, versión, CI y README | 5 | 10 | Los seis manejadores y Gateway incluyen Problem Details, `code` y `correlationId`; existe `/v1`, README y CI exitoso del SHA Azure; workflow candidato ampliado; +5 | Ejecutar CI del commit candidato y comprobar en ejecución los errores de cada servicio. Puntuación provisional sujeta a evaluación docente. |
| 9. Seguridad | 5 | 5 | Código de scopes y `client_credentials` examinado; se conserva evidencia 401, CORS, red y permisos; +0 | 403 con cuenta de prueba, token de servicio válido, scopes efectivos y contención de credenciales históricas. |
| **Total** | **77** | **88/99** | **+11/99**, sin otorgar puntos por pruebas no realizadas | 11 puntos técnicos posibles en criterios 4 y 9. |

`88 / 99 × 90 = 80,00 / 90`, normalización propuesta pendiente de aceptación docente. La demostración permanece sin calificar: con una técnica confirmada, 0/5/10 puntos de demostración darían 80/85/90 sobre 100. La mejora de criterio 8 se basa en el CI exitoso del SHA Azure y el código revisado, no en una ejecución del nuevo candidato; el docente podría mantener ese criterio parcial hasta ver el nuevo CI.

### Contratos y calidad

La matriz detallada está en `docs/matriz-contratos-soa.md`: Identity 23 operaciones, Proposal 34, Project 50, Document 30, Report 17 y Audit 7. Se compararon métodos/rutas normalizando nombres de parámetros, y se expandió el patrón de dashboards de Report a sus tres valores. Las 161 operaciones declaradas tienen correspondencia estática con anotaciones Spring; la matriz lista parámetros, referencias de cuerpo, respuestas y seguridad declaradas. Se validaron sintaxis JSON, referencias locales, `operationId` duplicados y obligatoriedad de parámetros de ruta: **0 errores detectados**. Los seis contratos declaran autenticación en todas las operaciones. Este análisis no demuestra que todos los DTO, respuestas, permisos y validaciones coincidan semánticamente en ejecución.

`Backend/identity-service/src/main/java/com/example/identityservice/api/IdentityController.java:55-58` implementa `POST /api/v1/users/import-existing` y `ApiModels.java:18-21` define `ImportUser`; se incorporaron al OpenAPI candidato el cuerpo, los estados y el esquema correspondiente. Esta operación de mantenimiento **no se añadió al Gateway** ni se modificó seguridad o comportamiento de producción. El SHA desplegado no contiene esa adición documental. Una comparación dentro de las imágenes no pudo completarse: el acceso sin token al contrato devuelve 401 y el cálculo alternativo del hash no produjo un resultado válido. La revisión automática rechazó el intento inicial de extraer los JAR completos por riesgo de exposición de código; no se copiaron JAR ni se deshabilitó autenticación.

El workflow `.github/workflows/investitrack-ci.yml:3-7` se amplió para PR a `main` y `deploy/azure`, y push a `main`, `deploy/azure` y `fix/soa-compliance`. No incorpora pasos SSH o despliegue. La inspección estática comprobó esos disparadores y la presencia de pruebas frontend, Maven, Gradle y Python; el archivo todavía no se ejecutó en GitHub ni se validó con un parser YAML instalado localmente. El controlador de Azure continúa asociado a `deploy/azure` y sus propias reglas; publicar el candidato no se ha comprobado en producción.

Los seis manejadores `Problems.java` (Identity, Project, Document, Report y Audit) y `Backend/proposal-service/src/main/java/com/example/proposalservice/api/ApiExceptionHandler.java:38-44`, así como `Backend/API-gateway/src/main/java/com/example/apigateway/web/Problems.java:22-35`, establecen el mismo modelo general Problem Details con `code` y `correlationId`. Se observó un error real del Gateway en Azure; no se han ejercitado todas las ramas de error de los siete componentes.

### Comunicación, colas, seguridad e IA

Se contaron, sin mostrar el texto de los logs, las líneas existentes de los últimos cuatro días de los seis dominios y se buscaron rechazos de auditoría, agotamiento de reintentos, indisponibilidad, conexión rechazada, timeout y 401/403. Los logs accesibles tenían 32–51 líneas por servicio y ninguno coincidió con esos patrones. Esto **no demuestra que no hubiera fallos antes de la retención o reinicio**, ni identifica los dos mensajes históricos de `audit.failed-events`. `Backend/audit-service/src/main/java/com/example/auditservice/infrastructure/MessagingConfiguration.java:26-44` establece que la cola recibe rechazos sin reencolar o fallos tras reintentos; no permite distinguir cuál de esos motivos corresponde a cada mensaje. No se consumieron, leyeron ni reprocesaron mensajes.

`Backend/report-service/src/main/java/com/example/reportservice/infrastructure/WorkloadTokens.java:25-51` implementa `client_credentials`; `RemoteServices.java:29-30,39-40,49-54,62-75,79-88` muestra llamadas y fallos a Identity, Proposal y Project. Identity exige scopes en `Backend/identity-service/src/main/java/com/example/identityservice/api/SecurityConfiguration.java:23-33,42-46`; Proposal y Project añaden scopes y restricciones por cliente en sus clases `SecurityConfiguration`. Eso es evidencia de código, no de emisión o alcance efectivos de un token. No se usaron cuentas productivas ni de prueba para ejecutar 403 o emisión de tokens en esta fase.

Preparar con Fernando y Nathan una prueba autorizada con identidades sintéticas de rol bajo y cliente de servicio: obtener un token sin registrarlo, comprobar 403 en un recurso prohibido, realizar una lectura válida con scope adecuado y repetir con scope insuficiente; registrar solo fecha, SHA, endpoint, estados HTTP, ID de correlación y resultado, nunca tokens ni datos personales. La entrega y el reproceso de eventos deben probarse en un entorno aislado, sin provocar fallos en producción.

La búsqueda de rutas `ai-service`, `agent-service` y `rag-service` recorrió todas las ramas locales y remotas de este repositorio y no encontró proyectos con esos nombres. Esto no descarta una implementación bajo otro nombre o en otro repositorio al que no se tenga acceso. El asistente real sigue pendiente en el árbol candidato (`front/src/api/assistant.api.ts`); la demo no prueba RAG. Eduardo debe confirmar trabajo externo antes de implementar nada nuevo.

El check `Workers Builds: investitrack-ai`, app GitHub `cloudflare-workers-and-pages`, falló el `2026-12-03T05:46:50Z` para `beca67b`. Es evidencia de una ejecución independiente de Cloudflare en ese momento, compatible con la integración antigua reportada por el usuario; no demuestra por sí sola que la integración siga instalada actualmente ni afecta la salud observada de Azure. No se desconectó ningún servicio.

### Procedimiento de contención de secretos históricos — requiere autorización operativa

1. Fernando identifica propietarios, entornos y fechas de las credenciales en `origin/main:Backend/identity-service/.env:4` y `origin/main:Backend/API-gateway/http/http-client.env.json:13,15,17,19`, y en historial, copias o forks, sin copiar ni imprimir valores. Los JWT históricos se observaron caducados en la auditoría previa; verificar revocación y vencimientos vigentes sin exponer tokens.
2. Con el responsable de Azure, comparar identificadores no sensibles y verificar si la contraseña de base sigue en uso; revisar logs y alcance sin exponer valores. Preparar credenciales sustitutas en un gestor autorizado y una ventana, respaldo y rollback probados.
3. Solo con autorización expresa, revocar o rotar las credenciales todavía vigentes, actualizar sus consumidores por el procedimiento operativo y comprobar el acceso válido nuevo y el rechazo del anterior. Evitar copiar secretos a issues, comandos visibles o logs.
4. Coordinar tratamiento de historia Git, clones y forks con el equipo; reescribir historia puede afectar colaboradores y requiere autorización propia. La ausencia de archivos en el árbol de la candidata no revoca secretos ni limpia historia.
5. Nathan registra fecha, responsables, sistemas afectados y resultados sanitizados; termina cuando los secretos expuestos ya no autentican y se haya decidido el tratamiento de copias históricas.

### Preparación de la entrega — comandos propuestos, no ejecutados

Trabajar desde el worktree de `fix/soa-compliance`. Los archivos previstos son `.github/workflows/investitrack-ci.yml`, `Backend/identity-service/src/main/resources/openapi.json`, `RESULTADOS_CORRECCIONES_SOA.md`, `docs/matriz-contratos-soa.md` y `docs/reporte-soa.md`. Revisar que no se incluyan `.env` privados, cachés ni logs. Los informes previos sin rastrear en el checkout original permanecen intactos y no forman parte automática del commit candidato.

```bash
git status --short
git diff --check
git diff -- .github/workflows/investitrack-ci.yml Backend/identity-service/src/main/resources/openapi.json
git add .github/workflows/investitrack-ci.yml Backend/identity-service/src/main/resources/openapi.json RESULTADOS_CORRECCIONES_SOA.md docs/matriz-contratos-soa.md docs/reporte-soa.md
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Document SOA evidence and validate contracts in CI"
# Solo después de autorización para operaciones remotas:
git push -u origin fix/soa-compliance
gh pr create --base main --head fix/soa-compliance --title "Consolidate SOA implementation and evidence" --body "Consolidate the Azure implementation, document verified SOA evidence and enable CI for main."
gh pr checks --watch
gh run list --branch fix/soa-compliance
# Tras revisión, checks y autorización específica para integrar a main:
gh pr merge --merge
```

`gh` no está instalado en este equipo; esos comandos requieren instalarlo/autenticarlo o usar GitHub web. Tras el merge autorizado, registrar el SHA real de `main` y el enlace al CI correspondiente en el reporte mediante un cambio revisado posterior; nunca adjudicar al merge candidato el CI de `beca67b`. Revisar reglas de protección y el check Cloudflare antes de integrar. No se han ejecutado estos comandos de confirmación o publicación.

## Evidencia histórica de la fase anterior

**Fecha de observación:** 3 de diciembre de 2026 (hora de Ciudad de México; los registros de Docker están en UTC). **Sistema observado:** `https://investitrack-ai.northcentralus.cloudapp.azure.com`. La evaluación combina comprobaciones de solo lectura en Azure, solicitudes HTTPS externas, código de Git y resultados de GitHub Actions. No se reiniciaron servicios, modificaron datos, actualizaron imágenes ni cambiaron reglas o configuración de producción.

## Estado y revisiones

| Elemento | Resultado |
|---|---|
| Rama y commit en `/opt/investitrack` | `deploy/azure`, `beca67b3fcb6d7e3dc4e24728e1ae54070bf98b4`; `git status --porcelain` sin salida. |
| `origin/deploy/azure` | Mismo commit `beca67b3fcb6d7e3dc4e24728e1ae54070bf98b4`. |
| `origin/main` | `953fe06b34efba32e77219353912c4ba2981d07d`; tres commits exclusivos del reporte frente al ancestro común. |
| Rama candidata local | `fix/soa-compliance`, merge `6fccba35635897d72c7d4873318a0fcd9c841c24`, padres `953fe06` y `beca67b`; merge realizado con autorización explícita. Este commit todavía no incluye los documentos de esta auditoría, que son archivos de trabajo sin confirmar. |
| Diferencia del candidato confirmado frente a Azure | Solo añade `Reporte–SOA.md`, conservado desde `main`; `git merge-base --is-ancestor` confirmó que ambas puntas son ancestros. No se ha publicado el candidato ni integrado a `main`. |
| Fecha del último candidato observado | El journal registró `Validated candidate: beca67b...` el **2 de diciembre de 2026 a las 23:34:30**, hora de Ciudad de México (`2026-12-03T05:34:30Z`). El Gateway arrancó a las 23:40:53 locales. Son evidencias de esa operación y arranque, no una marca garantizada de finalización de todo el despliegue. |

El código del checkout de Azure coincide con el commit remoto, pero las fechas de inicio de los contenedores difieren: los despliegues pueden actualizar solo algunos servicios. No se ha probado criptográficamente que cada imagen ejecutada se haya construido del commit exacto.

## Servicios y recursos observados

`docker compose ... ps -a` mostró **15 contenedores activos y saludables**: seis dominios (`identity-service`, `proposal-service`, `project-service`, `document-service`, `report-service`, `audit-service`), `api-gateway`, `frontend`, `nginx`, `postgres`, `keycloak`, `rabbitmq`, `minio`, `clamav` y `malware-scanner`. `identity-init` y `minio-init` habían finalizado con **código 0**. Los seis servicios de dominio tenían PIDs del host distintos: 814313, 416480, 1158989, 1160515, 1161862 y 1163006 respectivamente, en esa instantánea.

| Servicio / imagen observada | Estado | Puerto interno / publicación |
|---|---|---|
| Identity / `investitrack-identity-service` | healthy | 8081/tcp; sin publicación al host |
| Proposal / `investitrack-proposal-service` | healthy | 8082/tcp; sin publicación al host |
| Project / `investitrack-project-service` | healthy | 8083/tcp; sin publicación al host |
| Document / `investitrack-document-service` | healthy | 8084/tcp; sin publicación al host |
| Report / `investitrack-report-service` | healthy | 8085/tcp; sin publicación al host |
| Audit / `investitrack-audit-service` | healthy | 8087/tcp; sin publicación al host |
| Gateway / `investitrack-api-gateway` | healthy | 8080/tcp interno |
| Frontend / `investitrack-frontend` | healthy | 80/tcp interno |
| Nginx Compose / `nginx:1.27-alpine` | healthy | `127.0.0.1:8080 → 80` |
| PostgreSQL / `postgres:16` | healthy | 5432/tcp interno |
| Keycloak / `quay.io/keycloak/keycloak:26.8.2` | healthy | 8080, 8443 y 9000/tcp internos |
| RabbitMQ / `rabbitmq:4-management` | healthy | 5672 y 15672/tcp internos, entre otros |
| MinIO / `investitrack/minio-local` | healthy | `127.0.0.1:9000 → 9000` |
| ClamAV / `clamav/clamav:1.4`; scanner / `investitrack-malware-scanner` | healthy | Sin publicación al host observada |

También se observó `investitrack-identity-test-postgres`, `postgres:16`, activo y sin etiqueta del proyecto Compose. Consumía 160,9 MiB en la instantánea. Su propósito y necesidad actuales no se comprobaron; **no se detuvo ni eliminó**. Solicitar al responsable su revisión antes de cualquier acción.

`docker stats --no-stream` registró en un instante CPU entre 0 y 7,30 % por contenedor; no es una prueba de carga. En el host, `free -h` mostró RAM total 7,7 GiB, usada 4,5 GiB y disponible 3,2 GiB; swap 4 GiB con 212 KiB usados; disco raíz 123 GiB, 21 GiB usados, 17 %. La carga del sistema fue `0.40, 0.60, 0.76`. La memoria de ClamAV era 946,1 MiB y la de Keycloak 555,7 MiB. Las cifras varían con el tiempo.

Las redes `investitrack_backend` e `investitrack_edge` eran `bridge`. Desde el Nginx de Compose, `getent hosts` resolvió Gateway, los seis dominios, Keycloak, PostgreSQL, RabbitMQ y MinIO. Esto prueba resolución desde ese contenedor, no desde todos los servicios. `systemctl is-active` informó `active` para Nginx de host, `investitrack-autodeploy.timer` y `certbot.timer`. `docker compose -f docker-compose.yml -f infra/azure/docker-compose.public.yml config -q`, con `PUBLIC_ORIGIN` definida, pasó en el servidor sin reinicios. Los hashes Git de `docker-compose.yml` y del overlay coincidieron entre servidor y candidato (`37f85e8896387956c8907773be30f2ab06d6ed4f` y `e2f24163049f868f3d173400dc0d8814279a1961`). Una tercera consulta de hash tuvo un error por terminación de línea; no se usa como evidencia.

## Verificación de seguridad, persistencia y comunicación

### HTTPS, frontera y autenticación

| Prueba externa | Resultado real |
|---|---|
| `GET /` por HTTPS | 200 |
| `GET /realms/investitrack/.well-known/openid-configuration` | 200 |
| `GET /api/v1/users` sin credenciales | 401 |
| Misma API con bearer deliberadamente inválido | 401, `application/problem+json`, código `UNAUTHENTICATED` |
| Misma API con `Origin: https://example.invalid` | 403, `application/problem+json`, código `CORS_REJECTED`, sin `Access-Control-Allow-Origin` |
| `GET /internal/v1/users/00000000-0000-0000-0000-000000000000/status` desde Internet | 404; el mismo endpoint en Identity desde la red Docker, sin token, respondió 401 |
| Conexión TCP desde este equipo | 80 y 443 conectaron; 8080–8085, 8087, 5432, 5672, 9000 y 15672 expiraron. Es evidencia desde este origen y momento, no una auditoría completa de NSG. |

El certificado servido fue validado por el cliente TLS, emitido por Let's Encrypt (intermedia `YE2`), válido desde `2026-12-03 01:04:53 UTC` hasta `2027-03-03 01:04:52 UTC`. El rechazo del origen externo y del token inválido no sustituye una prueba con token válido de usuario de permisos insuficientes; esta última quedó pendiente por no disponer de cuentas de prueba autorizadas para usar en esta sesión. El rechazo 401 tampoco prueba por sí solo todos los casos de validación JWT o servicio a servicio.

### Bases de datos

Se inspeccionaron en memoria las variables de los seis contenedores sin imprimir contraseñas. Las cuentas configuradas son, respectivamente, `identity`, `proposal`, `project`, `document`, `reporting` y `audit`; las seis contraseñas estaban presentes y eran distintas entre sí. Esto no determina su fortaleza, antigüedad ni si están expuestas históricamente.

La consulta de solo lectura `has_database_privilege(..., 'CONNECT')` generó una matriz 6 × 6: cada rol tenía conexión a su base propia y no a ninguna de las otras cinco. Además, seis intentos de conexión cruzada con `psql -w` desde el contenedor de PostgreSQL fueron rechazados **por permisos**: `identity → proposal_db`, `proposal → project_db`, `project → document_db`, `document → reporting_db`, `reporting → audit_db` y `audit → identity_db`. La prueba comprueba restricciones de conexión de esas rutas y no revisa exhaustivamente cada sentencia SQL ni bases ajenas a la matriz.

El material sensible identificado en la auditoría histórica sigue siendo un riesgo mientras no se confirme su revocación: `origin/main:Backend/identity-service/.env` y `origin/main:Backend/API-gateway/http/http-client.env.json`. No se imprimieron valores ni se rotaron credenciales. El árbol candidato elimina esos archivos, pero el historial y otras copias podrían conservarlos.

### HTTP, mensajería y contratos

La respuesta 401 de Identity desde Nginx demuestra conectividad HTTP interna sin credenciales. Los seis servicios respondieron 401 a `/v3/api-docs` sin autenticación desde la red Docker: los endpoints existen como rutas protegidas o al menos la política intercepta la solicitud; **no se obtuvo el contrato**, por lo que falta verificar su contenido desplegado y correspondencia con cada servicio. Los seis `openapi.json` versionados están en `Backend/<servicio>/src/main/resources/`. No se expusieron endpoints para la auditoría.

RabbitMQ informó **7 conexiones** y un consumidor en cada cola `proposal.domain-events`, `project.domain-events`, `reporting.domain-events` y `audit.domain-events`, además de un consumidor en `document.malware-scan`. Se observaron **2 mensajes en `audit.failed-events`, 0 consumidores**. No se inspeccionó el contenido ni se consumieron o modificaron mensajes. Esto demuestra conexiones y consumidores, no una entrega extremo a extremo de un evento. Solicitar a Fernando y Nathan investigar la causa con un procedimiento de solo lectura y datos sanitizados antes de reprocesar.

El código `Backend/proposal-service/src/main/java/com/example/proposalservice/infrastructure/IdentityClient.java` y `Backend/report-service/src/main/java/com/example/reportservice/infrastructure/RemoteServices.java` usa HTTP, límites de tiempo y credenciales; no se demostró una transacción autenticada entre servicios en esta sesión. El Gateway deshabilita propietarios `ai,notification` por defecto; el frontend en modo real devuelve 501 para el asistente (`front/src/api/assistant.api.ts`). No existe servicio RAG ejecutable en el árbol evaluado.

## CI y estado de la rúbrica

La API de check-runs de GitHub para el SHA `beca67b` devolvió **11 checks**: `investitrack-ci`, frontend, los siete proyectos backend y `deployment-tests` aparecen `success`; adicionalmente, `Workers Builds: investitrack-ai`, proveedor `cloudflare-workers-and-pages`, aparece `failure`. El fallo de Workers es un check independiente; no demuestra un fallo de los contenedores Azure observados. Conviene revisar por qué permanece conectado a GitHub y si debe retirarse mediante el procedimiento de Cloudflare autorizado. [Ejecución de CI principal](https://github.com/AxelMS01/InvestiTrack-AI/actions/runs/47043330704/job/144037485965). Ninguno de esos resultados acredita que el nuevo merge local `6fccba3` haya ejecutado CI.

| # | Criterio | Máximo | Estado provisional | Puntos | Base y brecha |
|---|---|---:|---|---:|---|
| 1 | Servicios independientes | 15 | Cumple | 15 | Seis contenedores, PIDs e imágenes separados y saludables. |
| 2 | Persistencia propia | 15 | Cumple provisional | 15 | Seis usuarios y contraseñas distintos, matriz completa de CONNECT y seis denegaciones cruzadas; no se revisó cada consulta SQL posible. |
| 3 | Contratos explícitos | 12 | Parcial | 6 | Seis contratos versionados; los endpoints protegidos devolvieron 401 y no se pudo contrastar contenido desplegado/controladores. |
| 4 | Comunicación por red | 12 | Parcial | 6 | DNS y HTTP interno responden; RabbitMQ tiene conexiones y consumidores, pero falta demostrar una operación autenticada y un evento completo; dos mensajes fallidos. |
| 5 | Punto de entrada común | 8 | Cumple provisional | 8 | HTTPS y Gateway responden, puertos de servicios internos no accesibles desde este origen y ruta interna externa 404; falta evaluación completa de todas las redes y rutas. |
| 6 | Despliegue independiente | 15 | Cumple provisional | 15 | Dockerfiles, Compose válido y seis servicios saludables. No se reconstruyeron imágenes ni se acredita el SHA exacto de cada imagen. |
| 7 | Descubrimiento | 2 | Cumple | 2 | DNS de Docker resuelve desde Nginx y Compose configura nombres de servicio. |
| 8 | Errores, versión, pruebas y documentación | 10 | Parcial | 5 | `/api/v1`, Problem Details de Gateway, README y CI exitoso de Azure; falta verificar formato uniforme entre todos los servicios y CI del candidato. |
| 9 | Seguridad entre servicios | 10 | Parcial | 5 | 401, token inválido, CORS rechazado, frontera y cuentas separadas. Falta prueba con rol insuficiente, JWT válido y credenciales de servicio; secretos históricos pendientes. |
| | **Total** | **99** | | **77** | |

Normalización provisional: **77/99 × 90 = 70,00/90**. La demostración vale entre 0 y 10 y está **pendiente**; escenarios con la técnica confirmada: 70, 75 o 80 sobre 100 con demostración de 0, 5 o 10. Frente a los **64/99** de la auditoría preliminar de Azure, son **13/99** adicionales por evidencia nueva, no necesariamente por correcciones nuevas. Frente a `main` en la auditoría anterior son 14/99, pero la instancia y CI evaluadas corresponden a Azure y no se atribuyen a `main`. El docente decide la calificación y la normalización.

## Comandos de evidencia

Los siguientes comandos son de consulta. Se muestran sin credenciales; **no** ejecutar comandos de reinicio, borrado o escritura para reproducir la auditoría. Definir `PUBLIC_ORIGIN` en la sesión SSH evita el error de interpolación del overlay; no imprime ni cambia el `.env`.

```powershell
ssh -i "$env:USERPROFILE\Downloads\investitrack-server_key.pem" azureuser@investitrack-ai.northcentralus.cloudapp.azure.com
```

```bash
cd /opt/investitrack
git branch --show-current
git rev-parse HEAD
git status --porcelain
export PUBLIC_ORIGIN=https://investitrack-ai.northcentralus.cloudapp.azure.com
docker compose -f docker-compose.yml -f infra/azure/docker-compose.public.yml config -q
docker compose -f docker-compose.yml -f infra/azure/docker-compose.public.yml ps -a
docker stats --no-stream
docker network ls --filter label=com.docker.compose.project=investitrack
systemctl is-active nginx investitrack-autodeploy.timer certbot.timer
free -h
df -h /
docker exec investitrack-rabbitmq-1 rabbitmqctl list_queues -q name messages consumers
docker exec investitrack-postgres-1 psql -U postgres -d postgres -At -c "SELECT r.rolname, d.datname, has_database_privilege(r.rolname,d.datname,'CONNECT') FROM pg_roles r CROSS JOIN pg_database d WHERE r.rolname IN ('identity','proposal','project','document','reporting','audit') AND d.datname IN ('identity_db','proposal_db','project_db','document_db','reporting_db','audit_db') ORDER BY 1,2;"
```

Desde una máquina externa: `curl -i https://investitrack-ai.northcentralus.cloudapp.azure.com/api/v1/users` debe permitir observar la respuesta sin token, sin añadir credenciales reales. La prueba de CORS usa `curl -i -H 'Origin: https://example.invalid'` sobre la misma ruta. No incluir tokens, claves o datos personales en capturas.

## Pendientes y guion de demostración

1. Mostrar la aplicación desplegada y el candado HTTPS; explicar el certificado. **Observado:** página 200 y OIDC discovery 200.
2. Con cuentas de prueba autorizadas, iniciar sesión y mostrar perfiles y permisos; verificar 401 sin token y 403 con rol insuficiente. **Pendiente:** no se utilizaron cuentas ni se probó 403 por rol.
3. Con datos sintéticos y autorización para escribirlos, recorrer propuesta, evaluación, aprobación, proyecto, documento y dashboard. **Pendiente:** estas operaciones modifican datos y no se ejecutaron en esta auditoría de solo lectura.
4. Mostrar `docker compose ... ps -a`, los seis servicios saludables, la matriz de permisos y la ausencia de puertos publicados externos. Explicar que las pruebas de red son desde un origen concreto.
5. Mostrar colas y consumidores RabbitMQ sin leer contenido. Mencionar los dos eventos fallidos y su investigación pendiente; no demostrar reintentos ni reprocesos en producción.
6. Mostrar contratos versionados y el resultado CI del SHA Azure; explicar que verificar los contratos desplegados requiere una cuenta autorizada, sin publicar rutas internas.
7. Indicar que el asistente real RAG está pendiente; no presentar la simulación como implementación real. No provocar caídas ni hacer pruebas de carga en el servidor.

Acciones posteriores: Fernando y Nathan investigan los dos mensajes fallidos y revisan credenciales históricas; Axel y Nathan validan el recorrido de usuario y los permisos con cuentas de prueba; Eduardo documenta el alcance real de IA. Antes de incorporar la rama candidata a `main`, revisar sus documentos, comprobar CI del commit final y solicitar autorización para la publicación y el merge a `main`.
