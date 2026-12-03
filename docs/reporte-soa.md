# Reporte oficial de cumplimiento SOA — InvestiTrack AI

**Proyecto:** InvestiTrack AI. **Fecha de evaluación:** 3 de diciembre de 2026. **Repositorio:** https://github.com/AxelMS01/InvestiTrack-AI. **Aplicación:** https://investitrack-ai.northcentralus.cloudapp.azure.com. **Código desplegado según Git en la VM:** `deploy/azure`, `beca67b3fcb6d7e3dc4e24728e1ae54070bf98b4`. **Candidata evaluada:** `fix/soa-compliance`, merge base `6fccba35635897d72c7d4873318a0fcd9c841c24` más las correcciones de esta fase; verificar el SHA final con `git rev-parse HEAD`. La candidata no está incorporada a `main` ni publicada. Los resultados de Azure y CI corresponden al SHA desplegado; los cambios candidatos todavía no se han ejecutado en CI ni desplegado.

## Arquitectura y alcance

InvestiTrack AI tiene **seis servicios de dominio**: Identity, Proposal, Project, Document, Report y Audit. Estaban en contenedores independientes, con PIDs distintos y estado `healthy`. La infraestructura incluye frontend, API Gateway, Nginx, Keycloak, PostgreSQL, RabbitMQ, MinIO y escáner. Son componentes de infraestructura y no cuentan como servicios de dominio adicionales. El servicio real de IA/RAG no está implementado en el árbol; el frontend real informa 501. Notificaciones también permanecen fuera del alcance implementado.

```mermaid
flowchart LR
  U[Cliente HTTPS] --> H[Nginx de host]
  H --> N[Nginx Compose]
  H -->|URL prefirmada| M[MinIO]
  N --> F[Frontend]
  N --> G[API Gateway]
  N --> K[Keycloak OIDC]
  G --> I[Identity]
  G --> P[Proposal]
  G --> J[Project]
  G --> D[Document]
  G --> R[Report]
  G --> A[Audit]
  I & P & J & D & R & A --> DB[(PostgreSQL: bases separadas)]
  I & P & J & D & R & A -. configuración de eventos .-> Q[RabbitMQ]
  D --> M
```

El diagrama combina servicios observados con relaciones de configuración y código. No se demostró un evento ni una transacción autenticada completa entre dominios durante la auditoría.

| Dominio | Responsabilidad | Base configurada | Puerto interno | Estado observado |
|---|---|---|---:|---|
| Identity | Cuentas, perfiles, roles y permisos | `identity_db` | 8081 | healthy |
| Proposal | Propuestas y evaluación | `proposal_db` | 8082 | healthy |
| Project | Proyectos, actividades e hitos | `project_db` | 8083 | healthy |
| Document | Documentos y metadatos | `document_db` y S3 | 8084 | healthy |
| Report | Proyecciones y reportes | `reporting_db` | 8085 | healthy |
| Audit | Auditoría y exportaciones | `audit_db` | 8087 | healthy |

Las bases comparten un servidor PostgreSQL, pero emplean roles y bases distintos. Se verificaron los 36 permisos de conexión entre esos roles y bases: cada rol pudo conectar a su base y no a las demás; seis intentos cruzados fueron rechazados por permisos. Las contraseñas configuradas estaban presentes y eran distintas, sin divulgar sus valores.

## Evaluación oficial preliminar

| # | Criterio | Estado | Puntos | Evidencia y brechas |
|---|---|---|---:|---|
| 1 | Servicios independientes | Cumple | 15/15 | Azure: seis contenedores saludables con procesos y Dockerfiles propios; configuración `docker-compose.yml:142,181,214,249,331,365`. |
| 2 | Persistencia propia | Cumple provisional | 15/15 | Azure: seis roles, contraseñas y bases; matriz de permisos y seis rechazos cruzados observados. Código: `infra/postgres/init/001-databases.sh:4-25`. Falta revisión completa de SQL. |
| 3 | Contratos explícitos | Cumple en la candidata | 12/12 | Seis OpenAPI `Backend/<servicio>/src/main/resources/openapi.json`, versión 1.0.0; 161 operaciones en `docs/matriz-contratos-soa.md`. `IdentityController.java:55-58` se añadió a `identity-service/src/main/resources/openapi.json:19`. La comparación completa de DTO, errores y contratos en ejecución queda pendiente; el 401 previo refleja protección, no ausencia. |
| 4 | Comunicación por red | Parcial | 6/12 | Azure: DNS, HTTP interno, siete conexiones RabbitMQ y consumidores. Código: `Backend/report-service/src/main/java/com/example/reportservice/infrastructure/RemoteServices.java:29-30,39-40,54,62-75,79-88`. Falta flujo autenticado y entrega completa de eventos. |
| 5 | Entrada común | Cumple provisional | 8/8 | Azure: HTTPS 200, API sin token 401, ruta interna externa 404; puertos internos expiraron desde el origen de prueba. Código: `infra/azure/nginx-internal.conf:18-39`. No se acreditan todas las redes posibles. |
| 6 | Despliegue independiente | Cumple provisional | 15/15 | Azure: Compose raíz validado y seis servicios saludables; código: `docker-compose.yml:142,181,214,249,331,365` y Dockerfiles. No se comprobó el SHA de construcción de cada imagen ni se hizo reconstrucción. |
| 7 | Descubrimiento de servicios | Cumple | 2/2 | Azure: nombres de servicios y dependencias resolvieron desde Nginx; código: `docker-compose.yml:192,224,261,342,374`. |
| 8 | Errores, versión, pruebas y documentación | Cumple provisional | 10/10 | Código: `Backend/proposal-service/src/main/java/com/example/proposalservice/api/ApiExceptionHandler.java:38-44`, `Backend/API-gateway/src/main/java/com/example/apigateway/web/Problems.java:22-35`, README y `.github/workflows/investitrack-ci.yml:3-7,13-68`. CI `beca67b` exitoso; el workflow candidato aún no se ha ejecutado. |
| 9 | Seguridad entre servicios | Parcial | 5/10 | Azure: token inválido, CORS y accesos internos sin credenciales rechazados; código: `Backend/identity-service/src/main/java/com/example/identityservice/api/SecurityConfiguration.java:23-33,42-46` y `Backend/report-service/src/main/java/com/example/reportservice/infrastructure/WorkloadTokens.java:25-51`. Falta 403 por rol y llamada válida. Secretos históricos pendientes. |
| | **Total técnico** | **Provisional** | **88/99** | |

La escala de nueve criterios suma 99. Interpretación provisional: `88/99 × 90 = 80,00/90`. La demostración está pendiente: con técnica confirmada, escenarios de 0, 5 y 10 puntos de demostración serían **80, 85 y 90/100**. Quedan 11 puntos técnicos por recuperar en comunicación y seguridad. La estimación anterior era 77/99; el incremento de 11 puntos refleja la revisión de contratos y errores/CI, no una nueva prueba integral del sistema. La aceptación de estados y normalización corresponde al docente.

## Resultados verificables

- `GET /` respondió 200 sobre HTTPS. El certificado Let's Encrypt validado vence el **3 de marzo de 2027 a las 01:04:52 UTC**.
- `GET /api/v1/users` sin credenciales y con bearer inválido respondió 401; un origen CORS ajeno recibió 403 `CORS_REJECTED`. La ruta interna consultada respondió 404 desde fuera y 401 sin token desde la red Docker.
- Los puertos 80 y 443 aceptaron conexiones desde el equipo de prueba; 8080–8085, 8087, 5432, 5672, 9000 y 15672 expiraron. Estas observaciones solo representan ese origen y momento.
- `docker compose ... config -q` pasó en la VM; 15 componentes activos estaban saludables, y dos inicializadores terminaron con código 0. Host Nginx, temporizador de Certbot y temporizador de despliegue estaban activos.
- RabbitMQ tenía siete conexiones y consumidores en colas de dominio. `audit.failed-events` contenía dos mensajes sin consumidores; no se consultó su contenido ni se modificó la cola.
- El check `investitrack-ci`, frontend, siete proyectos backend y pruebas de despliegue constaban como exitosos para `beca67b` en [GitHub Actions](https://github.com/AxelMS01/InvestiTrack-AI/actions/runs/47043330704/job/144037485965). Un check separado de Cloudflare Workers figuró fallido y requiere revisión de su conexión.

### Pruebas locales de la candidata

En Windows con Java 25, Maven/Gradle, PostgreSQL temporal aislado de Testcontainers y servidores HTTP simulados se aprobaron las suites completas del backend: **333 pruebas**, 0 fallos, 0 errores y 0 omitidas: Gateway 159, Identity 33, Proposal 34, Project 35, Document 24, Report 24 y Audit 24. Las pruebas nuevas cubren deduplicación y conflicto de eventos en `IngestionUnitTests`, y emisión simulada, caché y rechazo de `client_credentials` en `WorkloadTokensTests`. El Gateway prueba 401 sin token, token inválido, 403 por rol y rechazo de rutas internas usando JWT sintéticos. Estas pruebas no demuestran una llamada autenticada real de producción.

El frontend pasó typecheck, lint, **146 pruebas Vitest** y compilación; algunas pruebas usan mocks o modo demo. Pasaron **19 pruebas Python**: 6 de validación de contratos/secretos, 10 de infraestructura Azure y 3 de Keycloak, estas últimas con mocks. La validación de 161 operaciones y las dos configuraciones Compose también pasaron; `docker compose config` no inicia contenedores. Un intento inicial de `ProposalApiTests` produjo 7 errores de inicialización porque el sandbox no podía acceder al motor; se repitió con acceso autorizado y PostgreSQL temporal y pasó con 7/7. Posteriormente pasaron las suites completas. No se utilizó una base productiva ni la instalación local existente.

## Seguridad, limitaciones y acciones

La fecha de finalización interna solicitada es el **4 de diciembre de 2026**. Las acciones que dependan de autorización, cuentas o CI externo no pueden garantizarse para esa fecha.

1. **Seguridad — Fernando y Nathan; objetivo 4 de diciembre:** inventariar y verificar la vigencia de las credenciales históricas de `Backend/identity-service/.env` y `Backend/API-gateway/http/http-client.env.json` de `main`; preparar revocación/rotación autorizada y tratamiento de historial y copias. No se han rotado.
2. **Mensajería — Fernando y Nathan; objetivo interno 4 de diciembre:** investigar sin consumir los dos mensajes de `audit.failed-events`; `MessagingConfiguration.java:26-44` describe rechazo y agotamiento de reintentos, pero los logs actuales no identifican cuál ocurrió. No reprocesar sin aprobación.
3. **Seguridad y comunicación — Fernando, Axel y Nathan; objetivo interno 4 de diciembre:** con cuentas y datos de prueba autorizados, verificar 403 por rol insuficiente, scopes, una llamada interservicio y contratos protegidos. Las pruebas con servidor simulado ya pasan; la comunicación real queda pendiente.
4. **Entrega y CI — Axel y Nathan; objetivo interno 4 de diciembre:** revisar el diff, publicar la rama solo tras autorización, ejecutar CI del SHA final, revisar Cloudflare y solicitar autorización para integrar a `main`.
5. **IA — Eduardo; integración programada el 4 de diciembre:** conservar componentes y rutas deshabilitadas hasta que exista implementación real. Revisar con Axel el contenedor adicional de prueba sin detenerlo ni eliminarlo sin autorización.

**Integrantes:** Axel Monjaras — Team Leader y Frontend Developer; Fernando Najera — Backend Developer; Eduardo Aguilar — AI Developer; Nathan Huerta — QA y Requirements Analyst.

**Pruebas manuales comunicadas por el responsable:** Axel reportó acceso desde dispositivos externos, creación de cuentas y desactivación de cuentas. Son testimonios del responsable, no pruebas ejecutadas u observadas directamente por Codex en esta fase; faltan fecha específica, capturas y datos de prueba para reproducirlas.

**Declaración de honestidad académica:** las observaciones reales, las revisiones de código, las pruebas locales, el CI anterior y las verificaciones reportadas por Axel se identifican por separado. No se afirma que los cambios candidatos estén desplegados, ni que los flujos pendientes hayan pasado, ni que los mensajes fallidos se hayan inspeccionado o corregido.

## Guion de demostración académica

1. Abrir la URL HTTPS y mostrar el certificado; explicar la arquitectura y los seis dominios.
2. Iniciar sesión con una cuenta de prueba autorizada y demostrar permisos de dos roles; mostrar una petición sin token que obtiene 401. La prueba de 403 por rol está pendiente.
3. Si se autoriza la creación de datos sintéticos, recorrer propuesta, evaluación, aprobación, proyecto, documento y dashboard. Ninguno de esos flujos se ha declarado exitoso en esta auditoría.
4. Mostrar estados de contenedores, permisos entre bases, DNS, colas y resultado de CI del commit Azure. Mostrar los dos eventos fallidos como pendiente conocido.
5. Explicar que RAG real y notificaciones no están implementados y que no se harán pruebas de caída ni carga contra producción.

Para comandos detallados, resultados, diferencias de ramas y límites de las pruebas, consultar `RESULTADOS_CORRECCIONES_SOA.md` en la raíz de esta rama candidata. No se expusieron contraseñas, tokens ni información personal en el reporte.
