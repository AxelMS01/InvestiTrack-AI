# Auditoría técnica SOA de InvestiTrack AI

**Fecha:** 2 de diciembre de 2026. **Alcance principal:** `origin/main`, commit `953fe06b34efba32e77219353912c4ba2981d07d`. **Comparación:** `origin/deploy/azure`, commit `beca67b3fcb6d7e3dc4e24728e1ae54070bf98b4`. Todas las rutas de evidencia se refieren a `origin/main` salvo que se indique otra rama. El análisis es principalmente estático: la existencia de código, configuración o pruebas no demuestra que una funcionalidad haya funcionado en ejecución.

## A. Resumen ejecutivo

Hay **seis servicios de dominio** con proyectos y procesos separados: Identity, Proposal, Project, Document, Report y Audit. Se identificaron un API Gateway, Keycloak, configuraciones de PostgreSQL y código de mensajería. Cada servicio tiene Dockerfile y contrato OpenAPI versionado. Los clientes internos analizados usan HTTP con límites de tiempo y contemplan fallos.

La entrega en `main` todavía tiene brechas importantes: no existe Compose integrado en la raíz ni CI en esa rama; el README raíz está vacío; se encontraron credenciales y tokens versionados; la integración real del frontend presenta incompatibilidades con las rutas del Gateway; IA y notificaciones figuran como rutas, pero no como servicios ejecutables. La mensajería de cinco servicios está deshabilitada por defecto. No se han demostrado el aislamiento efectivo de las bases ni el rechazo de solicitudes internas en ejecución.

**Preparación:** requiere correcciones y una demostración integrada reproducible. La estimación preliminar es **63/99**, equivalente a **57,27/90** bajo la normalización propuesta; la demostración permanece sin calificar. El docente podría valorar de otro modo las evidencias parciales o exigir comprobación dinámica.

La rama de trabajo activa era `fix/backend-warnings`, commit `a7cfbea2bb3d69bd209de0c489131af213eb0c6e`; no es la rama principal auditada. Antes de crear este archivo, `git status --short` mostraba únicamente elementos no rastreados preexistentes: `.autodeploy-worktree/`, `.deploy-review.tar.gz`, `.deploy-user-changes/`, `.review-deploy/` y `ervicio Estado`. Se conservaron. La referencia local `main` apunta a `46b19ac`, anterior a `origin/main`; por ello se inspeccionaron directamente los objetos de `origin/main`, sin cambiar de rama. `git rev-list --left-right --count origin/main...origin/deploy/azure` devolvió `3 16`: son ramas divergentes, no se debe sustituir una evaluación de `main` por la de Azure.

En `deploy/azure` sí existen `docker-compose.yml`, `infra/azure/docker-compose.public.yml`, Dockerfile de frontend y `.github/workflows/investitrack-ci.yml`; el workflow configura pruebas para frontend, siete proyectos backend y scripts de despliegue. Esto es **configuración**, no prueba de que el commit de `main` haya pasado CI ni de que la producción actual corresponda a ese commit. La aplicación desplegada puede diferir de lo aquí evaluado.

## B. Inventario de servicios

Los puertos y bases son valores configurados por defecto, no una comprobación de listeners o permisos efectivos. «Compose local» significa manifiesto separado del servicio, no un despliegue integral.

| Servicio | Responsabilidad | Tecnología | Base de datos | Puerto | Dockerfile | Incluido en Compose | Estado |
|---|---|---|---|---:|---|---|---|
| Identity | Perfiles, roles y autorización | Java, Spring Boot, Gradle, Spring Data JDBC | `identity_db` | 8081 | Sí | No tiene uno propio en `main` | Implementado; ejecución no comprobada |
| Proposal | Propuestas y evaluaciones | Java, Spring Boot, Maven, JPA | `proposal_db` | 8082 | Sí | `Backend/proposal-service/compose.yaml` | Implementado; integración no comprobada |
| Project | Proyectos, actividades e hitos | Java, Spring Boot, Maven | `project_db` | 8083 | Sí | `Backend/project-service/compose.yaml` | Implementado; integración no comprobada |
| Document | Documentos y metadatos; cliente S3 compatible | Java, Spring Boot, Maven | `document_db`; almacenamiento externo S3 | 8084 | Sí | `Backend/document-service/compose.yaml` | Implementado parcialmente; procesadores externos no demostrados |
| Report | Proyecciones, indicadores y exportaciones | Java, Spring Boot, Maven | `reporting_db` | 8085 | Sí | `Backend/report-service/compose.yaml` | Implementado; reconstrucción no probada |
| Audit | Eventos de auditoría y exportaciones | Java, Spring Boot, Maven | `audit_db` | 8087 | Sí | `Backend/audit-service/compose.yaml` | Implementado; mensajería apagada por defecto |

Las evidencias de cada fila están en `Backend/<servicio>/Dockerfile`, su `pom.xml` o `build.gradle`, y `src/main/resources/application.properties:1-5`. Cada proyecto tiene clase principal y recursos propios. La independencia de compilación y despliegue se infiere de la estructura, pero no se ejecutó una compilación durante esta auditoría. `Backend/InvestiTrackBack/` contiene artefactos compilados rastreados; no se contabilizó como servicio de dominio con proyecto fuente identificable.

**Infraestructura y funcionalidades ausentes:**

| Componente | Configuración encontrada | Estado en `main` |
|---|---|---|
| Frontend | `front/`, Vite; `.env.example:1-2` activa demo | Código presente; sin Dockerfile en `main` |
| API Gateway | `Backend/API-gateway/`, Dockerfile, puerto 8080, gestión 9090 | Infraestructura de entrada, no servicio de dominio; sin Compose integrado |
| Keycloak | `Backend/keycloak/compose.yaml:1-23`, puerto 8180 en loopback, volumen y red externa | IdP configurado en modo `start-dev`; no es servicio de dominio |
| PostgreSQL | Configuración por servicio y Compose locales con volúmenes | Infraestructura; roles y permisos efectivos sin verificar |
| RabbitMQ | Productores, outbox y consumidores en código | No hay broker integrado raíz; activación efectiva no demostrada |
| S3/MinIO | `Backend/document-service/src/main/resources/application.properties:17-18` | Endpoint configurado; Compose local no levanta MinIO |
| IA / RAG | Rutas del Gateway y adaptador demo en frontend | **Pendiente:** no existe `Backend/ai-service/` en el árbol examinado; no se acreditan RAG, base propia ni seguridad |
| Notificaciones | `Backend/API-gateway/src/main/resources/routes.tsv:136-143` | Rutas previstas sin servicio ejecutable en `main` |

## C. Arquitectura observada

El siguiente diagrama muestra relaciones configuradas en código, no conexiones verificadas en ejecución. Los servicios y bases son lógicos: no se afirma que todos estén desplegados ni que sus puertos sean públicos. No se dibujan IA ni notificaciones como servicios existentes.

```mermaid
flowchart LR
  Browser[Cliente / navegador] --> Front[Frontend Vite: demo o API]
  Front -. integración real por verificar .-> GW[API Gateway :8080]
  GW --> I[Identity :8081]
  GW --> P[Proposal :8082]
  GW --> J[Project :8083]
  GW --> D[Document :8084]
  GW --> R[Report :8085]
  GW --> A[Audit :8087]
  GW -. validación JWT / JWKS .-> K[Keycloak :8180]
  P -->|HTTP: perfil / estado| I
  P -->|HTTP: metadatos| D
  R -->|HTTP: autorización / proyecciones| I
  R -->|HTTP: proyecciones| P
  R -->|HTTP: proyecciones| J
  I --- IDB[(identity_db)]
  P --- PDB[(proposal_db)]
  J --- JDB[(project_db)]
  D --- DDB[(document_db)]
  R --- RDB[(reporting_db)]
  A --- ADB[(audit_db)]
  D -. endpoint configurado .-> S3[Almacenamiento S3 compatible]
  I -. outbox configurable .-> MQ[RabbitMQ externo si se configura]
  P -. mensajería desactivada por defecto .-> MQ
  J -. mensajería desactivada por defecto .-> MQ
  D -. mensajería desactivada por defecto .-> MQ
  R -. mensajería desactivada por defecto .-> MQ
  A -. mensajería desactivada por defecto .-> MQ
```

El Gateway contiene rutas hacia IA y notificaciones que carecen de backend en `main`. La accesibilidad pública real no pudo comprobarse desde este entorno. El Compose local de Proposal publica `127.0.0.1:8082:8082` (`Backend/proposal-service/compose.yaml:19-21`), lo cual solo acredita ese manifiesto y no la configuración completa del servidor. `Backend/keycloak/compose.yaml:11-12` también limita su puerto al loopback.

## D. Cumplimiento de la rúbrica

Los puntos son una **estimación preliminar**, no un resultado oficial ni una afirmación de pruebas superadas. Los estados parciales recogen evidencia favorable e incertidumbre; los puntos dependen de la interpretación docente y requieren las verificaciones indicadas.

| # | Criterio | Estado | Puntos | Evidencia: ruta y línea | Brecha | Acción correctiva | Responsable |
|---|---|---|---:|---|---|---|---|
| 1 | Servicios independientes | Cumple, sujeto a ejecución | 15/15 | Seis proyectos en `Backend/`; p. ej. `identity-service/build.gradle:1-16`, `proposal-service/pom.xml` y Dockerfiles propios | Compilación y ciclos de despliegue independientes no ejecutados | Compilar y desplegar dos o más por separado y guardar resultados | Fernando |
| 2 | Persistencia propia | Parcial | 7,5/15 | `identity-service/src/main/resources/application.properties:4`; `report-service/src/main/resources/application.properties:3`; `report-service/src/main/java/com/example/reportservice/infrastructure/RemoteServices.java:19-25,55-68` | Bases configuradas separadas, pero no se comprobaron permisos efectivos ni todas las consultas; IA no existe | Auditar SQL y roles, probar denegación cruzada con usuarios de servicio | Fernando y Nathan |
| 3 | Contratos explícitos | Cumple provisional | 12/12 | Seis `Backend/<servicio>/src/main/resources/openapi.json`, `info.version` 1.0.0; `Backend/API-gateway/src/main/resources/routes.tsv:1-9` | Contratos presentes en Git; correspondencia exhaustiva con controladores y eventos sin probar | Validar esquemas y comparar endpoints, añadir contract tests | Fernando y Nathan |
| 4 | Comunicación por red | Parcial | 6/12 | `proposal-service/src/main/java/com/example/proposalservice/infrastructure/IdentityClient.java:18,26-28,60-70`; propiedades de mensajería de Proposal `:25` | Hay HTTP y manejo de fallos; falta prueba integrada, frontend real incompatible y eventos deshabilitados por defecto | Probar flujo real y caída; habilitar eventos con idempotencia y reintentos seguros | Fernando y Axel |
| 5 | Punto de entrada común | Parcial | 4/8 | Gateway `src/main/resources/routes.tsv:2-9,119-143`; `front/src/api/auth.api.ts:35-44` | Gateway existe, pero frontend usa `/auth/*`, mientras rutas declaradas usan `/api/v1/*`; aislamiento público no verificado y rutas a servicios ausentes | Integrar OIDC y rutas reales; bloquear rutas internas públicamente; retirar o desactivar rutas ausentes | Axel y Fernando |
| 6 | Despliegue independiente | Parcial | 7,5/15 | Seis Dockerfiles; `Backend/proposal-service/compose.yaml:1-28`; árbol raíz sin Compose | No existe `docker compose up` integral desde raíz; faltan frontend y dependencias integradas | Preparar Compose raíz reproducible, healthchecks y dependencias | Fernando y Axel |
| 7 | Descubrimiento | Parcial | 1/2 | `Backend/API-gateway/src/main/resources/application.properties:18-25`; Identity `application.properties:15-20` | Variables disponibles, pero defaults `localhost` y algunas URL vacías necesitan configuración explícita para contenedores | Configurar DNS de Compose y variables por entorno; probar sin IP fija | Fernando |
| 8 | Errores, versionado, pruebas y documentación | Parcial | 5/10 | `Backend/audit-service/src/main/java/com/example/auditservice/api/Problems.java:13-20,36-37`; Gateway `routes.tsv:2-9`; `README.md` vacío; sin `.github/workflows/` | Se observan Problem Details y `/api/v1`; hay pruebas, pero sin CI en `main` y README raíz vacío; uniformidad completa no validada | Incorporar CI y README; verificar errores con pruebas contractuales | Nathan y Axel |
| 9 | Seguridad entre servicios | Parcial | 5/10 | `Backend/identity-service/src/main/resources/application.properties:10-14`; `proposal-service/.../IdentityClient.java:38-40,60`; ubicaciones sensibles en F-01 | Código JWT/workload presente; secretos versionados y protección efectiva sin prueba dinámica | Rotar credenciales vigentes, retirar del historial mediante proceso acordado y probar 401/403 | Fernando y Nathan |

El flujo de dominio identificable es Proposal → Identity: `IdentityClient.resolve` consulta `/api/v1/me` con el token de usuario, valida el estado y transforma fallos de dependencia en respuestas controladas; `active` consulta `/internal/v1/users/{id}/status` con credencial de servicio. Se configura conexión de 300 ms y solicitud de 1 s. Esto demuestra implementación del cliente, **no una ejecución real exitosa**. Report utiliza HTTP para consultar autorización y proyecciones (`RemoteServices.java:28-80`) en vez de requerir acceso directo documentado a las tablas de esos propietarios. En la migración `Backend/report-service/src/main/resources/db/migration/V1__reporting.sql:16,30-40` las referencias observadas son locales; ello no demuestra por sí solo todos los permisos ni todas las consultas posibles. IA no puede inspeccionarse porque su servicio no está presente.

Los consumidores de Proposal, Project, Document, Report y Audit tienen `MESSAGING_ENABLED:false` por defecto en sus respectivos `application.properties` (Proposal línea 25, Project 30, Document 26, Report 20, Audit 16). Identity tiene `OUTBOX_ENABLED:true` por defecto (`identity-service/.../application.properties:28`): activación de código no demuestra broker disponible ni entrega exitosa. Se han localizado publicadores `OutboxPublisher` y `@RabbitListener`. No se acreditan circuit breakers ni reintentos seguros de extremo a extremo; deben probarse, sobre todo en operaciones no idempotentes.

## E. Cálculo de puntuación

| Criterio | Estimación | Máximo | Recuperación hasta el máximo |
|---|---:|---:|---:|
| 1. Servicios | 15 | 15 | 0 |
| 2. Persistencia | 7,5 | 15 | 7,5 |
| 3. Contratos | 12 | 12 | 0 |
| 4. Comunicación | 6 | 12 | 6 |
| 5. Entrada común | 4 | 8 | 4 |
| 6. Despliegue | 7,5 | 15 | 7,5 |
| 7. Descubrimiento | 1 | 2 | 1 |
| 8. Calidad y documentación | 5 | 10 | 5 |
| 9. Seguridad | 5 | 10 | 5 |
| **Total** | **63** | **99** | **36** |

Interpretación provisional: `63 / 99 × 90 = 57,27 / 90`. La demostración vale de 0 a 10 y **aún no ha sido evaluada**. Si la estimación técnica se confirmara, con demostración 0, 5 o 10 la nota final sería respectivamente **57,27**, **62,27** o **67,27/100**. Los 36 puntos técnicos potenciales equivalen a 32,73 puntos normalizados; no deben sumarse dos veces cuando una misma corrección afecta varios hallazgos. El máximo teórico es 90 + 10 = 100. El método de normalización y las calificaciones parciales requieren confirmación docente.

## F. Hallazgos y prioridades

Los puntos en riesgo se expresan por criterio y se solapan. Complejidad: S hasta medio día, M uno a tres días, L más de tres días, como estimación orientativa.

| ID / prioridad | Problema, causa y evidencia | Criterios / puntos en riesgo | Solución, complejidad y riesgo de cambio | Responsable |
|---|---|---|---|---|
| F-01 P0 | Material sensible versionado: `Backend/identity-service/.env:4` contiene un valor no vacío de contraseña; `Backend/API-gateway/http/http-client.env.json:13,15,17,19` contiene JWT de prueba históricos. No se reproduce ningún valor. Validez o uso actual de la contraseña no verificados; JWT observados caducados. `.gitignore` no retira archivos ya rastreados. | 9 / hasta 5 puntos recuperables; posible impacto de seguridad | Inventariar, determinar vigencia, rotar si corresponde, sacar del árbol y gestionar historial y revocación con procedimiento acordado. M; riesgo medio de interrupción por rotación. | Fernando; Nathan valida |
| F-02 P1 | No hay Compose raíz ni Dockerfile de frontend en `main`; manifiestos locales parciales y red externa, p. ej. `Backend/proposal-service/compose.yaml`. | 6 / 7,5; también 5 y 7 | Adaptar manifiesto integrado de `deploy/azure` tras revisar diferencias, secretos y redes; no copiar ciegamente. L; riesgo medio para despliegue. | Fernando y Axel |
| F-03 P1 | `front/.env.example:1` habilita demo; `auth.api.ts:35-44` usa `/auth/me` y `/auth/login`, no declarados en `routes.tsv`; `http-client.ts:19-23` envía cookies pero no añade bearer automáticamente. No se acredita integración OIDC funcional en `main`. | 4 / 6 y 5 / 4 | Conectar frontend con flujo OIDC real y Gateway, validar rutas y control de sesión sin almacenar secretos en cliente. L; riesgo alto sobre login. | Axel y Fernando |
| F-04 P1 | El Gateway anuncia IA y notificaciones (`routes.tsv:119-143`), pero no hay proyectos respectivos; `front/src/api/assistant.api.ts:12-25` simula en demo y devuelve 501 en modo real. | 4 / 6 y 5 / 4, compartidos con F-03 | Desactivar rutas inexistentes e informar disponibilidad; si se requiere IA, implementarla y probar permisos RAG antes de exponerla. L; riesgo alto por acceso a documentos. | Eduardo y Fernando |
| F-05 P1 | Sin CI para `main`, README raíz vacío y falta `docs/reporte-soa.md`; reportes existentes no sustituyen evidencias de ejecución. | 8 / 5; entrega documental | Adaptar workflow de Azure para `main`, ejecutar pruebas y escribir README y reporte oficial una vez autorizadas las correcciones. M; riesgo bajo. | Nathan y Axel |
| F-06 P1 | Bases separadas por configuración, pero privilegios efectivos y ausencia de consultas cruzadas no están demostrados. | 2 / 7,5 | Revisar migraciones y SQL completo, crear roles mínimos y pruebas negativas de acceso cruzado. M; riesgo medio al cambiar permisos. | Fernando y Nathan |
| F-07 P2 | RabbitMQ y outbox tienen código, pero cinco servicios desactivan mensajería por defecto y no existe integración raíz; no se ha probado recuperación ni duplicados. | 4 / 6, compartidos | En entorno de pruebas, habilitar broker y colas, comprobar confirmaciones, reentrega, idempotencia y fallos; no aplicar reintentos ciegos a escrituras. M–L; riesgo medio. | Fernando y Nathan |
| F-08 P2 | Los defaults `localhost` y URLs vacías funcionan solo con topologías concretas (`API-gateway/.../application.properties:18-25`, `identity-service/.../application.properties:15-20`). | 7 / 1 | Inyectar nombres DNS y variables por entorno, documentar diferencias entre host y contenedor y probar resolución. S–M; riesgo bajo. | Fernando |
| F-09 P2 | Seguridad interna y exposición real sin verificación; cliente HTTP falló al intentar conectarse a Azure desde este entorno. No se ha probado 401/403 ni aislamiento de puertos. | 5 / 4 y 9 / 5, compartidos | Probar desde red externa y red privada con y sin token, comprobar roles y reglas; usar datos sintéticos. M; riesgo bajo en pruebas de lectura. | Nathan y Fernando |
| F-10 P3 | `Reporte–SOA.md` evalúa otro commit y atribuye IA implementada; reporta ausencia de outbox y exige registro dinámico pese a admitir variables. | 3, 4, 7 y entrega documental; sin suma independiente | Corregir con referencias al commit evaluado y crear el reporte oficial pedido cuando se autoricen cambios. S; riesgo bajo. | Nathan y Axel |

## G. Plan de corrección por integrante

### Axel Monjaras — coordinación y frontend

1. **Integración de sesión:** revisar `front/src/api/auth.api.ts`, `front/src/api/http-client.ts`, `front/src/lib/config.ts` y `Backend/API-gateway/src/main/resources/routes.tsv`; acordar con Fernando el flujo OIDC y modificar el cliente para usar rutas efectivamente disponibles. Validar login, sesión, expiración y logout con usuario de prueba y sin modo demo. Entregar registro de pruebas y solicitudes sin tokens. Termina cuando el recorrido usa el backend autenticado y un 401 no revela datos.
2. **Experiencia y entrega:** revisar `front/.env.example`, `front/src/api/assistant.api.ts` y `README.md`; distinguir demo de datos reales, mostrar IA no disponible si continúa ausente, y documentar instalación, arquitectura, variables sin valores y ejecución. Validar instrucciones desde un entorno limpio; entregar capturas y comandos. Termina cuando otra persona puede reproducir el arranque y conoce las limitaciones.
3. **Integración final:** coordinar incorporación selectiva de cambios compatibles de `deploy/azure` a una rama de trabajo; revisar conflictos y despliegue aislado con Fernando. Evidencia: revisión de diferencias y resultado de CI; termina tras validación de Nathan, sin asumir que un merge está autorizado por esta auditoría.

### Fernando Najera — backend, datos, seguridad y Docker

1. **Secretos y permisos:** revisar ubicaciones de F-01 y las migraciones/configuraciones `Backend/*/src/main/resources`; identificar tipo y vigencia sin divulgar valores, rotar los vigentes con ventana acordada y moverlos a gestor seguro. Configurar roles de mínimo privilegio por base y ejecutar pruebas negativas cruzadas. Entregar inventario sanitizado, resultado de rotación y matriz de permisos; termina cuando credenciales expuestas ya no sirven y ningún rol accede a otra base.
2. **Compose y descubrimiento:** revisar los seis Dockerfiles, los cinco Compose locales y, como referencia, `origin/deploy/azure:docker-compose.yml` e `infra/azure/docker-compose.public.yml`. Diseñar Compose raíz para frontend, Gateway, servicios y dependencias necesarias con DNS, redes privadas, volúmenes, healthchecks y variables documentadas. Ejecutar `docker compose config`, arranque limpio y comprobaciones de salud en entorno aislado. Entregar salida sanitizada y lista de imágenes; termina cuando el recorrido reproducible funciona sin procesos manuales no documentados.
3. **Contratos e integración:** revisar los seis `openapi.json`, `IdentityClient.java`, `RemoteServices.java`, políticas de seguridad y `routes.tsv`; comparar rutas y esquemas con controladores, arreglar incompatibilidades, y probar token de servicio, timeouts y fallos. Entregar resultados de pruebas de contrato y rechazo 401/403; termina cuando coinciden contratos y comportamiento probado.

### Eduardo Aguilar — IA y RAG

1. **Alcance explícito:** revisar `front/src/api/assistant.api.ts`, `front/src/demo/assistant.ts` y rutas `ai` del Gateway. Confirmar con el equipo si IA forma parte de la entrega y documentar que en `main` el modo real devuelve 501. Comprobar que el usuario recibe un estado coherente y que rutas sin backend no parecen funcionales. Entregar evidencia de UI y decisión de alcance; termina al evitar afirmaciones falsas de RAG.
2. **Si se exige IA real:** definir e implementar un servicio separado con contrato versionado, Dockerfile, integración HTTP, timeouts y autenticación de servicio y usuario; obtener documentos mediante APIs autorizadas, no consultando tablas privadas ajenas. Crear pruebas de aislamiento entre usuarios, denegación sin token, fuente autorizada y fallo del proveedor. Entregar contratos, pruebas sanitizadas y guía de variables; termina solo si las respuestas y citas respetan permisos y las pruebas pasan. No presentar el asistente simulado como RAG.

### Nathan Huerta — QA y requisitos

1. **Matriz reproducible:** contrastar cada criterio y la tabla D con el commit final de entrega; registrar evidencia con ruta, línea, comando, fecha, hash y resultado. Probar contrato frente a controlador, formato de errores y rutas `/v1`. Entregar matriz y evidencias sanitizadas; termina cuando cada afirmación es reproducible o figura como pendiente.
2. **Seguridad y resiliencia:** en entorno aislado probar requests sin token, con rol insuficiente y con token apropiado; intentar acceso cruzado a bases con roles de servicio; simular caída y recuperación de una dependencia. Registrar estado HTTP, tiempos y ausencia de fuga, nunca tokens. Termina cuando las pruebas pasan y se documenta cualquier defecto.
3. **CI y reporte final:** revisar `front/src/**/*.test.*`, `Backend/*/src/test` y el workflow de `deploy/azure`; proponer CI en `main` y ejecutar pruebas adecuadas con bases de prueba aisladas. Preparar `docs/reporte-soa.md` después de las correcciones, conforme a la ruta exigida. Evidencia: enlace a ejecución y reporte; termina con pipeline verde en el commit evaluado y validación del docente o responsable.

### Cinco acciones generales, ordenadas por impacto

1. Contener y rotar material sensible; comprobar políticas de acceso y aislamiento de bases y red (F-01, F-06, F-09).
2. Integrar Compose raíz seguro y DNS/configuración por entorno; comprobar arranque completo (F-02, F-08).
3. Conectar frontend, OIDC y Gateway, y retirar o desactivar rutas inexistentes (F-03, F-04).
4. Ejecutar pruebas de integración, resiliencia, contratos y seguridad; activar CI en `main` (F-05, F-07, F-09).
5. Actualizar README y crear el reporte oficial con evidencias y límites reales; decidir alcance verificable de IA (F-04, F-05, F-10).

## H. Preparación de la demostración

**Estado:** ningún flujo siguiente se ejecutó durante esta auditoría. Usar un entorno aislado y datos sintéticos; no detener ni modificar servicios de producción. Se necesitan cuentas de prueba de administrador, investigador y evaluador, y eventualmente coordinador, creadas por el equipo mediante el mecanismo autorizado. No se incluyen contraseñas ni tokens.

1. **Arranque:** tras incorporar y validar un Compose raíz, ejecutar `docker compose config`, luego `docker compose up -d --build` y `docker compose ps`. Resultado esperado: servicios requeridos sanos. Actualmente no se puede ejecutar ese procedimiento integral desde la raíz de `main` porque no existe el manifiesto. No mostrar solo Dockerfiles como evidencia de arranque.
2. **Ingreso y permisos:** iniciar sesión con cada rol, comprobar que frontend esté fuera de demo y que cada pantalla muestre datos del servidor. En una terminal, `curl -i http://localhost:8080/api/v1/users` sin credenciales debería devolver 401; con rol insuficiente, 403. Es una **expectativa pendiente**, no un resultado observado; verificar el puerto real y las políticas de seguridad.
3. **Proceso de dominio:** como investigador crear una propuesta sintética; como evaluador registrarle una evaluación y, con el rol autorizado, aprobarla y convertirla en proyecto si la interfaz y las reglas lo permiten. Mostrar identificadores sintéticos, respuestas de API y persistencia en los servicios propietarios. La capacidad completa y los permisos exactos necesitan prueba previa.
4. **Comunicación:** correlacionar la solicitud de Proposal con su consulta HTTP a Identity; mostrar correlación y manejo de 503 cuando Identity de pruebas no esté disponible, sin revelar bearer tokens. Reiniciar solamente el servicio aislado de pruebas, repetir y mostrar recuperación. En su caso verificar eventos, duplicados y reentrega con RabbitMQ habilitado.
5. **Documentos y dashboard:** cargar un documento de prueba, verificar estado y permisos de descarga; mostrar indicadores solo después de comprobar su origen y actualización. Los componentes de escaneo y extracción requieren validación particular.
6. **IA:** en `main`, explicar que el modo demo simula respuestas y que el modo real indica 501. Demostrar RAG y citas únicamente cuando se implemente y pase pruebas de autorización. No introducir documentos reales en una prueba no verificada.
7. **Cierre:** guardar capturas, registros sin secretos, hash y resultado CI; mostrar qué pruebas pasaron y cuáles quedaron pendientes. Nunca atribuir al commit `main` un resultado obtenido solo con `deploy/azure`.

## I. Pruebas y comprobaciones ejecutadas

| Comando o comprobación | Resultado observado | Alcance y límite |
|---|---|---|
| `git ls-remote` de `main` y `deploy/azure` | Referencias remotas identificadas como los hashes de la cabecera | La inspección posterior usa los objetos locales de esas referencias |
| `git rev-parse HEAD`, `git status --short`, `git rev-list --left-right --count origin/main...origin/deploy/azure` | HEAD `a7cfbea`; solo no rastreados preexistentes; divergencia `3 16` | No se cambió de rama ni se alteraron artefactos previos |
| `git ls-tree -r --name-only origin/main`, `git show`, `git grep` | Inspección de proyectos, configuración, clientes, contratos, migraciones, pruebas y reportes | Inspección estática; no equivale a ejecución |
| Python en memoria: parseo JSON de los seis OpenAPI | 6 contratos válidos con `info.version` 1.0.0; 15, 24, 33, 24, 15 y 7 rutas, respectivamente | No verifica coincidencia exhaustiva con controladores ni compatibilidad en runtime |
| Python en memoria: seis aserciones sobre el árbol Git | **6/6 verificaciones estáticas satisfechas**: Dockerfiles, contratos, ausencia de Compose raíz, ausencia de servicio IA, ausencia de CI y README vacío | Son verificaciones creadas para esta auditoría, no las pruebas del proyecto; confirmar ausencias no significa que el producto pase la rúbrica |
| `Get-Command docker,java,mvn` | Ejecutables encontrados | Tener herramientas instaladas no demuestra que Docker Engine o dependencias estén listos |
| GET HTTPS de `/`, `/api/v1/users` y `/internal/v1/users/00000000-0000-0000-0000-000000000000/status` al host Azure documentado | Tres `URLError`; no se recibieron códigos HTTP | No permite concluir que producción esté caída ni que acepte o rechace solicitudes; Azure sería evidencia de otra rama |
| `docker compose config` desde raíz de `main` | **No ejecutado:** no existe manifiesto raíz en ese commit | Existe un manifiesto distinto en `deploy/azure`; no se atribuye su comportamiento a `main` |
| Compilaciones Java/frontend y pruebas automatizadas existentes | **No ejecutadas**; ningún servicio puede declararse compilado o fallido, y no hay conteo de pruebas aprobadas/fallidas | El checkout activo es otra revisión; se evitó crear archivos adicionales y dependencias/BD de prueba en el repositorio. Se requiere ejecución aislada del commit `953fe06` y CI en `main` |
| Pruebas dinámicas de aislamiento, autenticación, flujos y recuperación | **No ejecutadas** | Requieren entorno integrado, credenciales de prueba y conectividad; permanecen pendientes |

## J. Auditoría del reporte anterior

Se encontró `Reporte–SOA.md` en la raíz de `main` (con guion en Unicode); no se encontró `docs/reporte-soa.md`, la ubicación requerida por el docente. El reporte cita el commit `46b19ac` en su línea 3, no el `953fe06` evaluado aquí. Las siguientes discrepancias son comprobables en el árbol actual y deben revisarse también contra el commit original si se corrige históricamente el reporte:

| Afirmación anterior | Contraste y corrección |
|---|---|
| Línea 6 y tabla línea 17: siete servicios incluyendo IA y `agent_db` | En el árbol de `origin/main` no existe `Backend/ai-service/`; el cliente real devuelve 501. No se puede afirmar RAG, base ni servicio de IA funcional. |
| Línea 31: menciona `ai-service` como directorio de evidencia | El directorio no está en el commit evaluado. Seis servicios de dominio sí tienen proyecto propio. |
| Línea 34: no se observa outbox | Sí hay clases `OutboxPublisher` y configuración de consumidores; otra cuestión es que los eventos estén deshabilitados por defecto o no se hayan comprobado en ejecución. |
| Línea 35: entrada común cumple | La presencia del Gateway no demuestra aislamiento público; el frontend de `main` usa rutas de autenticación que no se encuentran en el mapa declarado. Conviene calificar provisionalmente parcial. |
| Línea 37: no cumple por falta de Eureka/Consul | La rúbrica también admite variables de entorno; existen variables `*_SERVICE_URL`. La ausencia de registro dinámico por sí sola no implica cero. Persisten defaults de localhost y falta de integración comprobada. |
| Línea 38: cita README | `README.md` raíz está vacío y no se observó CI en `main`; los README de servicios no sustituyen el requisito de README raíz. |
| Línea 39: falta mTLS como brecha principal | La rúbrica admite tokens de servicio o mTLS; la ausencia de mTLS no prueba por sí misma incumplimiento. El material sensible versionado y la validación dinámica pendiente son brechas concretas. |
| Declaración final de evidencia completa | La afirmación debe revisarse en el commit indicado; varias rutas y el servicio de IA no corresponden al árbol actual y no se comprobaron despliegue ni ejecución. |

Los contratos versionados y las variables de descubrimiento ya son evidencia útil; con pruebas de correspondencia y configuración reproducible pueden sostenerse sus criterios sin implantar infraestructura innecesaria. La creación de `docs/reporte-soa.md` y las correcciones quedan para una fase posterior: esta auditoría no modifica el reporte existente ni el código.
