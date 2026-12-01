# Reporte de cumplimiento SOA: InvestiTrack

Equipo: Monjaras Santana Axel, Najera Rascon Fernando, Aguilar Sifuentes Eduardo, Huerta Centeno Nathan | Repositorio: https://github.com/AxelMS01/InvestiTrack-AI | Rama: main | Commit evaluado: 46b19ac68ca31a3750cdce239a1ef2c0f5e1cd65 | Fecha: 2026-12-01

## Arquitectura en una frase
El sistema consta de un API Gateway público (Spring Cloud Gateway WebFlux), Keycloak como proveedor de identidad OIDC/OAuth2 y siete microservicios backend independientes (Identity & Access, Proposal & Evaluation, Project Execution, Document, Dashboard & Reporting, AI Assistant y Audit; con Notification Service pendiente de implementar) que se comunican principalmente mediante llamadas síncronas REST/HTTP internas con bases de datos PostgreSQL dedicadas e infraestructura compartida de RabbitMQ y S3/MinIO.

## Servicios del sistema
| Servicio | Responsabilidad | Tecnología | Base de datos propia | Puerto |
| --- | --- | --- | --- | --- |
| API Gateway | Punto de entrada público, autenticación JWT, enrutamiento, CORS, límites y correlación | Java 21, Spring Boot 3.5, Spring Cloud Gateway WebFlux | No | 8080; gestión 9090 |
| Identity & Access | Perfiles, cuentas, roles, permisos y autorización interna | Java 21, Spring Boot 4.1.2, Spring Data JDBC, PostgreSQL, Flyway, RabbitMQ | Sí: PostgreSQL (`identity_db`) | 8081 |
| Proposal & Evaluation | Propuestas, evaluadores, evaluaciones y decisiones | Java 21, Spring Boot 4.1.2, Spring Data JPA, PostgreSQL, Flyway, RabbitMQ | Sí: PostgreSQL (`proposal_db`) | 8082 |
| Project Execution | Proyectos, miembros, actividades, hitos, evidencias y cierre | Java 21, Spring Boot 4.1.2, PostgreSQL, Flyway | Sí: PostgreSQL (`project_db`) | 8083 |
| Document | Metadatos, versiones, carga, descarga, escaneo y extracción | Java 21, Spring Boot 4.1.2, PostgreSQL, Flyway, almacenamiento S3 compatible (MinIO) | Sí: PostgreSQL (`document_db`) y bucket privado | 8084 |
| Dashboard & Reporting | Dashboards, indicadores, reportes y exportaciones | Java 21, Spring Boot 4.1.2, PostgreSQL, Flyway, RabbitMQ | Sí: PostgreSQL (`reporting_db`) | 8085 |
| AI Assistant | Conversaciones, preguntas, RAG y citas a documentos autorizados | Java 21, Spring Boot, Spring AI, PostgreSQL, Gemini compatible con OpenAI | Sí: PostgreSQL (`agent_db`) | 8086 |
| Audit | Registro inmutable, cadena de auditoría, búsquedas y exportaciones CSV | Java 21, Spring Boot 4.1.2, PostgreSQL, Flyway, RabbitMQ | Sí: PostgreSQL (`audit_db`) | 8087 |
| Keycloak | Identidad, autenticación OIDC/OAuth2, roles y credenciales workload | Keycloak 26.8.2 | Sí: volumen persistente de Keycloak | 8180 |

### Servicios o infraestructura adicionales
* **Notification Service:** No implementado (definido en arquitectura, sin proyecto ejecutable en el backend).
* **PostgreSQL:** Infraestructura compartida con bases de datos o instancias dedicadas por servicio (el gateway no usa base de datos).
* **RabbitMQ:** Infraestructura compartida configurada en varios servicios, aunque la mensajería está deshabilitada en algunos.
* **S3/MinIO:** Infraestructura compartida utilizada por Document para almacenamiento privado.
* **Malware Scanner / Text Extractor:** Trabajadores externos descritos en los contratos de Document, sin implementación completa en el workspace.

## Tabla de cumplimiento
| # | Criterio | Estado (Cumple / Parcial / No cumple) | Evidencia (ruta, línea o enlace) | Brecha detectada | Acción correctiva y responsable |
| --- | --- | --- | --- | --- | --- |
| 1 | Servicios independientes | Cumple | Directorios separados: `identity-service`, `proposal-service`, `project-service`, `document-service`, `report-service`, `ai-service`, `audit-service` (`Backend/.agents/backend-architecture.md`) | Algunos servicios comparten la misma infraestructura física durante el despliegue MVP. Falta `Notification Service`. | Definir `Notification Service` o documentar su exclusión formal. **Responsable:** Arquitecto/Tech Lead. |
| 2 | Persistencia propia | Parcial | Bases separadas configuradas: `identity_db`, `proposal_db`, `project_db`, `document_db`, `reporting_db`, `audit_db` y `agent_db` (ej. `project-service/src/main/resources/application.properties` y `compose.yaml`) | No existe un control central visible que impida consultas cruzadas o esquemas compartidos; la separación debe mantenerse operacionalmente. | Añadir revisión arquitectónica y pruebas de aislamiento de datos. **Responsable:** Backend Lead. |
| 3 | Contratos explícitos | Cumple | OpenAPI distribuido por el gateway y servicios: `openapi.json`, `routes.tsv`, `service-contracts.md` | Algunos contratos internos o eventos pueden no tener pruebas de compatibilidad. | Agregar contract tests y versionado por servicio. **Responsable:** QA/Backend. |
| 4 | Comunicación por red | Parcial | Spring REST/HTTP y llamadas entre servicios configuradas en el gateway y clientes internos (ej. `RemoteServices.java`) | Predomina comunicación síncrona HTTP; no se observa RabbitMQ/Kafka ni outbox implementado de forma activa. | Introducir broker/outbox para eventos asíncronos. **Responsable:** Arquitectura/Backend. |
| 5 | Punto de entrada común | Cumple | El API Gateway escucha en el puerto `8080` (gestión `9090`) y expone rutas hacia los servicios (`application.properties`) | Los servicios también tienen listeners propios; se requiere garantizar que sean privados en producción. | Restringir listeners internos mediante TLS/red privada. **Responsable:** DevOps/Security. |
| 6 | Despliegue independiente | Parcial | Dockerfiles y archivos `compose.yaml` separados para varios servicios (ej. `proposal-service`, `document-service`, `keycloak/compose.yaml`) | No existe un manifiesto único o pipeline visible que despliegue y verifique todos los componentes. Identity puede no tener compose propio. | Crear pipeline Compose/Kubernetes por servicio y pipeline integrado. **Responsable:** DevOps. |
| 7 | Descubrimiento de servicios | No cumple | El gateway usa URLs HTTP configuradas por variables de entorno (`application.properties`) | No hay Eureka, Consul, Kubernetes Service Discovery u otro registro dinámico. El DNS de Docker Compose es el único descubrimiento implícito. | Adoptar DNS de Compose/Kubernetes o definir Consul/Eureka según el entorno. **Responsable:** Arquitectura/DevOps. |
| 8 | Errores, versionado, pruebas y documentación | Parcial | Rutas `/api/v1`, OpenAPI, README, RFC 9457, pruebas unitarias/integración y scripts HTTP (ej. `API Gateway README`) | Falta evidencia visible de contract tests de eventos, pruebas end-to-end automáticas y una política formal de versionado. | Agregar contract tests, `CHANGELOG`/API version policy y pipeline automatizado. **Responsable:** QA/Tech Lead. |
| 9 | Seguridad entre servicios | Parcial | OAuth2/OIDC/JWT, Resource Server, audiencias, clientes workload y pruebas de seguridad (`SecurityConfiguration.java`) | No se observa mTLS ni rotación automática de secretos; validaciones de inventario deben confirmarse en producción. | Implementar secretos administrados, TLS/mTLS y rotación. **Responsable:** Security/DevOps. |

## Plan de corrección
1. **Implementar seguridad interna completa:** Configurar TLS/mTLS entre servicios junto con gestión y rotación automática de secretos. **Responsable:** DevOps/Security. **Fecha:** 15 de diciembre de 2026.
2. **Añadir despliegue común verificable:** Estandarizar manifiestos Compose/Kubernetes y health checks para todos los servicios. **Responsable:** DevOps. **Fecha:** 22 de diciembre de 2026.
3. **Completar descubrimiento y resolución:** Implementar DNS automatizado y eliminar URLs almacenadas directamente en la configuración de cada servicio. **Responsable:** Arquitectura/DevOps. **Fecha:** 5 de enero de 2027.
4. **Implementar eventos y patrón outbox:** Habilitar mensajería asíncrona para auditoría, reportes, notificaciones y operaciones desacopladas. **Responsable:** Backend Lead. **Fecha:** 12 de enero de 2027.
5. **Formalizar contratos y pruebas:** Establecer OpenAPI versionado, contract tests, pruebas E2E y documentación formal de cambios incompatibles. **Responsable:** QA/Tech Lead. **Fecha:** 19 de enero de 2027.

## Declaración de honestidad
Confirmamos que la evidencia citada existe en la rama `main` y commit `46b19ac68ca31a3750cdce239a1ef2c0f5e1cd65` indicados. La evidencia se tomó exclusivamente de los archivos existentes en esa revisión; no se realizó una validación de servicios ejecutándose en producción ni una inspección remota de secretos, certificados o redes.
