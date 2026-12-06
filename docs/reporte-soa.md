# Reporte de cumplimiento SOA: InvestiTrack AI

Equipo: Axel Monjaras Santana, Fernando Najera Rascon, Eduardo Aguilar Sifuentes y Nathan Huerta Centeno | Repositorio: https://github.com/AxelMS01/InvestiTrack-AI | Rama: `main` local | Commit evaluado: `123caefe089085a3c58a6de1c7720fa540af2bd4` | Fecha: 2026-12-05

El commit identifica el código revisado; este reporte se agrega posteriormente y todavía debe incorporarse al repositorio para su entrega. La revisión es estática y se limita a ese commit. El `main` local estaba un commit por delante de la referencia local `origin/main`; no se consultó el estado remoto ni el despliegue en esta revisión.

## Arquitectura en una frase

El frontend accede mediante un API Gateway a seis servicios de dominio independientes —Identity, Proposal, Project, Document, Report y Audit— que tienen bases PostgreSQL configuradas por dominio y se comunican mediante HTTP y mecanismos de mensajería RabbitMQ configurados; Keycloak proporciona identidad y Document utiliza almacenamiento compatible con S3.

En el commit evaluado no existe un proyecto ejecutable `Backend/ai-service` ni un servicio de notificaciones; el [cliente del asistente](../front/src/api/assistant.api.ts) devuelve 501. Hay código de IA en otras ramas, pero no forma parte del commit evaluado. La configuración del Gateway incluye destinos para IA y notificaciones, lo cual no demuestra que esos servicios estén disponibles.

## Servicios del sistema

Los puertos y bases son valores predeterminados de configuración y pueden cambiar mediante variables de entorno; no son una comprobación del entorno desplegado.

| Servicio | Responsabilidad | Tecnología | Base de datos propia | Puerto |
| --- | --- | --- | --- | --- |
| API Gateway | Entrada, enrutamiento y seguridad de las API | Java, Spring Cloud Gateway y Spring Security | No | 8080; gestión 9090 |
| Identity | Usuarios, roles y autorización | Java, Spring Boot y PostgreSQL | PostgreSQL: `identity_db` | 8081 |
| Proposal | Propuestas y evaluaciones | Java, Spring Boot y PostgreSQL | PostgreSQL: `proposal_db` | 8082 |
| Project | Proyectos, actividades e hitos | Java, Spring Boot y PostgreSQL | PostgreSQL: `project_db` | 8083 |
| Document | Documentos, versiones y metadatos | Java, Spring Boot, PostgreSQL y almacenamiento S3 compatible | PostgreSQL: `document_db`; objetos en S3 compatible | 8084 |
| Report | Consultas, indicadores y reportes | Java, Spring Boot y PostgreSQL | PostgreSQL: `reporting_db` | 8085 |
| Audit | Eventos y exportaciones de auditoría | Java, Spring Boot y PostgreSQL | PostgreSQL: `audit_db` | 8087 |
| Keycloak | Identidad y emisión de tokens OIDC/OAuth2 | Keycloak | Volumen persistente configurado; no se afirma un motor externo | 8180 local |

Fuentes: [configuración del Gateway](../Backend/API-gateway/src/main/resources/application.properties), configuración de [Identity](../Backend/identity-service/src/main/resources/application.properties), [Proposal](../Backend/proposal-service/src/main/resources/application.properties), [Project](../Backend/project-service/src/main/resources/application.properties), [Document](../Backend/document-service/src/main/resources/application.properties), [Report](../Backend/report-service/src/main/resources/application.properties), [Audit](../Backend/audit-service/src/main/resources/application.properties) y [Compose de Keycloak](../Backend/keycloak/compose.yaml).

## Tabla de cumplimiento

Los estados son una valoración técnica de la evidencia disponible en el commit, no una calificación oficial ni una prueba de producción.

| # | Criterio | Estado (Cumple / Parcial / No cumple) | Evidencia (ruta, línea o enlace) | Brecha detectada | Acción correctiva y responsable |
| --- | --- | --- | --- | --- | --- |
| 1 | Servicios independientes | Cumple | [Dockerfile de Identity](../Backend/identity-service/Dockerfile), [Proposal](../Backend/proposal-service/Dockerfile), [Project](../Backend/project-service/Dockerfile), [Document](../Backend/document-service/Dockerfile), [Report](../Backend/report-service/Dockerfile) y [Audit](../Backend/audit-service/Dockerfile). | La separación del código y las imágenes no acredita su estado actual en ejecución. | Verificar los procesos y versiones desplegadas. Responsable: Fernando y Nathan. |
| 2 | Persistencia propia | Parcial | [Configuración de Identity](../Backend/identity-service/src/main/resources/application.properties), [Proposal](../Backend/proposal-service/src/main/resources/application.properties) y [Document](../Backend/document-service/src/main/resources/application.properties); las demás bases se enlazan en la tabla de servicios. | Los nombres de bases están separados, pero esta revisión no verificó permisos, aislamiento efectivo ni conexiones cruzadas en el entorno entregado. | Probar aislamiento entre roles y bases. Responsable: Fernando y Nathan. |
| 3 | Contratos explícitos | Parcial | OpenAPI de [Identity](../Backend/identity-service/src/main/resources/openapi.json), [Proposal](../Backend/proposal-service/src/main/resources/openapi.json), [Project](../Backend/project-service/src/main/resources/openapi.json), [Document](../Backend/document-service/src/main/resources/openapi.json), [Report](../Backend/report-service/src/main/resources/openapi.json) y [Audit](../Backend/audit-service/src/main/resources/openapi.json). | No se verificó exhaustivamente que rutas, DTO, errores y seguridad coincidan con el comportamiento real. | Comparar contratos con controladores y pruebas de integración. Responsable: Fernando y Nathan. |
| 4 | Comunicación por red | Parcial | [Cliente HTTP de Report](../Backend/report-service/src/main/java/com/example/reportservice/infrastructure/RemoteServices.java) y [configuración RabbitMQ de Audit](../Backend/audit-service/src/main/resources/application.properties). | Hay clientes y configuración de mensajería, pero no se comprobó una llamada autenticada ni la entrega completa de un evento en esta revisión. | Ejecutar un flujo interservicio y uno de eventos con datos de prueba. Responsable: Fernando y Nathan. |
| 5 | Punto de entrada común | Parcial | [Destinos del Gateway](../Backend/API-gateway/src/main/resources/application.properties) y [rutas públicas](../Backend/API-gateway/src/main/resources/routes.tsv). | Las rutas están definidas, pero no se verificó que el Gateway sea la única entrada pública en el entorno entregado. | Comprobar exposición de puertos, rutas internas y acceso HTTPS. Responsable: Axel y Fernando. |
| 6 | Despliegue independiente | Parcial | [Compose de Proposal](../Backend/proposal-service/compose.yaml) y [Compose de Document](../Backend/document-service/compose.yaml), además de los Dockerfiles enlazados arriba. | Existen configuraciones por servicio; no se comprobó un despliegue o reconstrucción independiente ni un manifiesto integrado en este commit. | Documentar y probar despliegue y recuperación de cada servicio. Responsable: Axel y Fernando. |
| 7 | Descubrimiento de servicios | Parcial | [Compose de Proposal](../Backend/proposal-service/compose.yaml) define servicios y red compartida; el [Gateway](../Backend/API-gateway/src/main/resources/application.properties) configura las URL mediante variables. | La resolución de nombres depende del entorno y no se comprobó en ejecución; las URL predeterminadas usan `localhost`. | Configurar y verificar DNS y destinos en el entorno entregado. Responsable: Axel y Fernando. |
| 8 | Errores, versionado, pruebas y documentación | Parcial | [Errores de Proposal](../Backend/proposal-service/src/main/java/com/example/proposalservice/api/ApiExceptionHandler.java), [OpenAPI de Proposal](../Backend/proposal-service/src/main/resources/openapi.json), [pruebas del Gateway](../Backend/API-gateway/src/test/java/com/example/apigateway/ApiGatewayApplicationTests.java) y [README de Proposal](../Backend/proposal-service/README.md). | La existencia de pruebas y documentación no demuestra que hayan pasado para este commit; falta comprobar cobertura de contratos y flujos completos. | Ejecutar las suites y registrar resultados y versión evaluada. Responsable: Nathan y Fernando. |
| 9 | Seguridad entre servicios | Parcial | [Seguridad de Identity](../Backend/identity-service/src/main/java/com/example/identityservice/api/SecurityConfiguration.java) valida JWT, audiencias y scopes; [cliente de Report](../Backend/report-service/src/main/java/com/example/reportservice/infrastructure/RemoteServices.java) envía bearer tokens. | No se verificaron tokens válidos, rechazos por rol o scope, protección de red ni vigencia de credenciales en el entorno entregado. | Verificar autorización real e inventariar y rotar credenciales expuestas cuando corresponda. Responsable: Fernando y Nathan. |

## Plan de corrección

Fechas propuestas para seguimiento, sujetas a confirmación del equipo; no indican que las acciones se hayan realizado.

1. **Seguridad y credenciales:** inventariar las credenciales históricas, verificar su vigencia y gestionar su rotación; probar acceso con y sin permisos. Responsables: Fernando y Nathan. Fecha objetivo: 2026-12-08.
2. **Versión entregada y despliegue:** acordar el commit de entrega y comprobar imágenes, accesos, puertos, DNS y recuperación de los servicios en ese entorno. Responsables: Axel y Fernando. Fecha objetivo: 2026-12-09.
3. **Comunicación y persistencia:** probar una llamada autenticada, un evento de extremo a extremo y el aislamiento entre bases con datos de prueba. Responsables: Fernando y Nathan. Fecha objetivo: 2026-12-10.
4. **Contratos y pruebas:** contrastar OpenAPI con los controladores, ejecutar las suites del commit entregado y guardar resultados reproducibles. Responsables: Fernando y Nathan. Fecha objetivo: 2026-12-11.
5. **Alcance de IA:** decidir qué implementación se integrará y actualizar este reporte solo después de comprobar su funcionamiento en la versión entregada. Responsables: Eduardo y Axel. Fecha objetivo: 2026-12-12.

## Declaración de honestidad

La evidencia enlazada se revisó en el commit y la rama local indicados. Esta revisión se basó en archivos del repositorio; no ejecutó pruebas ni verificó el estado actual de Azure, CI, credenciales, redes o servicios en producción. Los resultados y observaciones de otras ramas o fechas no se atribuyen a este commit. La disponibilidad del commit y del reporte en el repositorio remoto debe verificarse al publicarlos.
