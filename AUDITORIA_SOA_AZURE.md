# Auditoría comparativa SOA: `main` y `deploy/azure`

**Fecha:** 3 de diciembre de 2026. **Evaluación principal:** `origin/deploy/azure` en `beca67b3fcb6d7e3dc4e24728e1ae54070bf98b4`. **Referencia comparativa:** `origin/main` en `953fe06b34efba32e77219353912c4ba2981d07d`. Se usa la misma rúbrica y se conservan los puntajes preliminares de `AUDITORIA_SOA.md`; no se modificó ese archivo.

## Resumen ejecutivo

`deploy/azure` contiene una integración sustancialmente más avanzada: Compose raíz, frontend en Docker, proxy Nginx, configuración OIDC con Keycloak, DNS y credenciales de servicios por variables, configuración de RabbitMQ, pruebas y un workflow de CI. Conserva **seis servicios de dominio**, no siete: el asistente de IA real sigue pendiente. Las rutas de IA y notificaciones están deshabilitadas por defecto y responden como funcionalidad no disponible según el código del Gateway.

La validación de Compose base y del overlay de Azure pasó con variables sintéticas. También pasaron tres pruebas Python de Keycloak y dos pruebas de configuración de Azure; la suite de Azure tuvo un error de importación en Windows por la dependencia Unix `fcntl`. Docker Engine no fue accesible, de modo que no se verificaron arranque, imágenes, salud, resolución DNS ni flujos en contenedores. Tampoco se comprobó en esta sesión el estado real del workflow remoto ni del servidor de producción.

Con una interpretación deliberadamente conservadora, el resultado comparativo es **63/99 para `main` y 64/99 para `deploy/azure`**, o **57,27/90 y 58,18/90** respectivamente. La diferencia es **1/99**, equivalente a **0,91/90** después de redondear. La mejora arquitectónica es mayor que la diferencia numérica porque varios criterios siguen en el tramo «parcial» hasta demostrar funcionamiento y CI. No se asignan puntos de demostración. Esta estimación no es la calificación oficial.

**Recomendación:** partir de `origin/main` en una futura rama `fix/soa-compliance` e integrar el historial completo de `origin/deploy/azure` mediante un merge revisado, preservando el reporte que existe solo en `main` y evitando restaurar archivos sensibles. El parche de `fix/backend-warnings` ya existe en Azure: `a7cfbea` y `55f3968` tienen el mismo `patch-id`, aunque son commits diferentes. No volver a aplicar ese parche sin comprobar antes el resultado de la integración. El procedimiento es una propuesta: no se creó la rama ni se ejecutó merge alguno.

## 1. Ramas, historial y diferencias

Se ejecutó `git fetch --all --prune` con éxito. Las referencias observadas son:

| Referencia | Commit | Observación |
|---|---|---|
| `origin/main` | `953fe06b34efba32e77219353912c4ba2981d07d` | Tres commits posteriores al ancestro, todos modifican el reporte SOA. |
| `origin/deploy/azure` | `beca67b3fcb6d7e3dc4e24728e1ae54070bf98b4` | 16 commits exclusivos frente a `main`, contando los merges. |
| `fix/backend-warnings` activa | `a7cfbea2bb3d69bd209de0c489131af213eb0c6e` | Parche equivalente a `55f3968`, incorporado a Azure por PR. No es ancestro literal de Azure. |
| `origin/feature/admin-backend-changes` | `55f3968919c034a43119c5a2212b42596da29482` | Su árbol es idéntico al de `origin/deploy/azure` en las revisiones examinadas. |
| `origin/feature/azure-autodeploy` | `6871ae32718db0d5e2ffce1a89303d69e5f68f40` | Automatización incorporada por PR. |
| `origin/appmod/java-upgrade-20261125225646` | `4083828` | Parte del historial de la rama Azure; cambios Java e integración. |
| `origin/Backend` | `722cd05514d9c641321df4437f54743ebf2f86c2` | Rama adicional identificada; no se ha demostrado que contenga aportaciones pendientes necesarias. Revisar antes de incorporarla. |

El ancestro común entre `origin/main` y `origin/deploy/azure` es `46b19ac68ca31a3750cdce239a1ef2c0f5e1cd65`. `git rev-list --left-right --count origin/main...origin/deploy/azure` devolvió `3 16`. Los tres commits exclusivos de `main` son `dff218c`, `e3cb59d` y `953fe06`: crean y actualizan `Reporte–SOA.md`. En Azure destacan `fe66ee9`, `0e3a89c`, `4979e5f`, `32ff988`, `dfcfcbb`, `da70935`, `b408568`, `4083828`, `e9d56a8`, `8f5b973`, `1ef6739`, `373a1ab`, `6871ae3`, `95a54a0`, `55f3968` y `beca67b`.

`git diff --no-renames --name-status origin/main origin/deploy/azure` muestra **113 adiciones, 78 eliminaciones y 106 modificaciones**; los cambios de nombre aparecen como eliminación y adición. La comparación de nombres incluye 45 rutas de `front`, 170 de `Backend` y 31 de `infra` con la detección de renombres habitual; los conteos no son independientes del criterio de Git. No deben interpretarse las eliminaciones como instrucciones de borrado durante esta auditoría.

| Área | Diferencias relevantes en Azure respecto de `main` |
|---|---|
| Frontend | `front/Dockerfile`, `front/default.conf`, `front/src/api/oidc.ts`, cliente bearer, `/api/v1`, pantallas institucionales y pruebas nuevas; demo desactivada en la configuración de imagen. El adaptador real de IA sigue devolviendo 501. |
| Backend | Java 25 en proyectos e imágenes; clientes `WorkloadTokens`; cambios de validación y navegación; aprovisionamiento y sincronización Keycloak en Identity, migraciones V4 y V5; correcciones de Proposal y cambios de nombres de paquete. |
| Infraestructura | `docker-compose.yml`, `infra/azure/`, proxy TLS de host, redes `backend`/`edge`, inicialización de PostgreSQL, MinIO, RabbitMQ y perfiles de escáner. |
| Seguridad | Retiro del árbol de varios `.env` y el archivo de tokens; `infra/verify-secrets.py`; usuarios de base por servicio; Keycloak y restricciones de Gateway. Su eliminación del árbol no elimina el historial ni demuestra rotación. |
| Pruebas | `.github/workflows/investitrack-ci.yml`, pruebas de OIDC y frontend, pruebas Python y pruebas backend adicionales. La existencia de CI no acredita por sí sola su último resultado. |
| Documentación | README raíz y guías de despliegue/usuarios. El reporte SOA de `main` no está en el árbol final de Azure; se debe preservar y corregir durante la consolidación. |
| IA | No se localizó proyecto ejecutable `Backend/ai-service` en ninguno de los dos árboles. `front/src/api/assistant.api.ts` conserva demo y 501 para modo real. |

`git diff origin/deploy/azure fix/backend-warnings` muestra únicamente siete rutas del workflow y la automatización presentes en Azure y ausentes en el árbol de `fix/backend-warnings`; no existe diferencia en el resto de archivos entre esas puntas. `git patch-id --stable` produjo el mismo identificador para `a7cfbea` y `55f3968`. Esto acredita equivalencia del parche, no identidad de commits ni de historial.

## 2. Arquitectura real configurada en Azure

Rutas de esta sección corresponden al commit `beca67b`, salvo indicación contraria. El diagrama presenta **configuración y código**, no funcionamiento comprobado:

```mermaid
flowchart LR
  U[Navegador] --> H[Nginx de host: HTTPS 443 / HTTP 80]
  H -->|loopback 8080| N[Nginx de Compose]
  H -->|documentos prefirmados: loopback 9000| S[MinIO]
  N -->|/| F[Frontend Vite en Nginx]
  N -->|/api/| G[API Gateway]
  N -->|/realms/investitrack/| K[Keycloak]
  G --> I[Identity]
  G --> P[Proposal]
  G --> J[Project]
  G --> D[Document]
  G --> R[Report]
  G --> A[Audit]
  I & P & J & D & R & A --> DB[(PostgreSQL: bases y roles separados)]
  I & P & J & D & R & A -. eventos configurados .-> Q[RabbitMQ]
  P -->|HTTP y credenciales| I
  R -->|HTTP y credenciales| I
  R -->|proyecciones HTTP| P
  R -->|proyecciones HTTP| J
  D --> S
```

`docker-compose.yml` define redes `backend` y `edge`, volúmenes, dependencias y healthchecks. La validación de configuración sin perfiles adicionales produjo 15 servicios de Compose, de los cuales 13 tienen healthcheck; los otros dos son tareas de inicialización. Esa cuenta incluye infraestructura, tareas y frontend. Existen además perfiles para componentes opcionales como escáner; no se incluyeron automáticamente en ese resultado. La publicación del Compose base y el overlay verificados quedó limitada a `127.0.0.1:8080` para Nginx y `127.0.0.1:9000` para MinIO. Esto no comprueba firewall, NSG, puerto 22 ni exposición real del servidor.

`infra/azure/nginx-host.conf` configura HTTP 80, HTTPS 443 y proxy a puertos de loopback; `infra/azure/nginx-internal.conf` envía `/api/` al Gateway, el realm a Keycloak y bloquea rutas como `/internal` y `/admin`. La ruta `/documents/` del proxy de host se dirige a MinIO para URL prefirmadas; deben verificarse sus permisos y alcance. La configuración no prueba que el host, certificado o reglas Azure estén efectivamente aplicados.

### Inventario de dominios

| Servicio | Responsabilidad | Tecnología y base configurada | Puerto interno | Dockerfile / Compose | Evidencia y límite |
|---|---|---|---:|---|---|
| Identity | Usuarios, roles, permisos, cuentas Keycloak | Spring Boot/Gradle, `identity_db` | 8081 | Sí / sí | `Backend/identity-service/`, migraciones V4/V5; sincronización no probada aquí |
| Proposal | Propuestas y evaluación | Spring Boot/Maven, `proposal_db` | 8082 | Sí / sí | `Backend/proposal-service/` |
| Project | Proyectos, actividades y miembros | Spring Boot/Maven, `project_db` | 8083 | Sí / sí | `Backend/project-service/` |
| Document | Documentos, permisos y metadatos | Spring Boot/Maven, `document_db`, S3 | 8084 | Sí / sí | `Backend/document-service/`; escaneo depende del perfil e integración |
| Report | Reportes y proyecciones | Spring Boot/Maven, `reporting_db` | 8085 | Sí / sí | `Backend/report-service/` |
| Audit | Registro y exportaciones | Spring Boot/Maven, `audit_db` | 8087 | Sí / sí | `Backend/audit-service/` |

Gateway, frontend, Keycloak, PostgreSQL, RabbitMQ, MinIO, Nginx, ClamAV y el escáner no se contabilizan como servicios de dominio. IA y notificaciones se consideran pendientes, no servicios implementados. Los seis contratos `Backend/<servicio>/src/main/resources/openapi.json` están versionados; también existe el contrato del Gateway. Su correspondencia exhaustiva con las implementaciones sigue pendiente.

## 3. Auditoría de los nueve criterios

Los estados y puntos son preliminares y se aplican independientemente a cada rama. En `main` se reproduce la auditoría anterior; «cumple» está sujeto a las limitaciones allí indicadas. En Azure no se asignan máximos que requieran una prueba de ejecución no observada. Los incrementos potenciales se solapan entre tareas y no se suman dos veces.

| Criterio | Máximo | Estado en main | Puntos main | Estado en deploy/azure | Puntos Azure | Evidencia en Azure, salvo indicación | Corrección o comprobación pendiente |
|---|---:|---|---:|---|---:|---|---|
| 1. Servicios independientes | 15 | Cumple provisional | 15 | Cumple provisional | 15 | Seis proyectos, Dockerfiles y servicios separados en `docker-compose.yml` | Compilar y desplegar al menos dos independientemente; aún no ejecutado. |
| 2. Persistencia propia | 15 | Parcial | 7,5 | Parcial | 7,5 | `infra/postgres/init/001-databases.sh:4-25` crea base/rol por dominio y revoca acceso público | Probar permisos efectivos y ausencia de lectura cruzada con roles reales de prueba; no hay IA que evaluar. |
| 3. Contratos explícitos | 12 | Cumple provisional | 12 | Cumple provisional | 12 | Seis OpenAPI versionados, p. ej. `Backend/identity-service/src/main/resources/openapi.json` | Contract tests que contrasten todos los controladores y eventos. |
| 4. Comunicación por red | 12 | Parcial | 6 | Parcial | 6 | `Backend/proposal-service/src/main/java/com/example/proposalservice/infrastructure/IdentityClient.java`, Compose con RabbitMQ y `MESSAGING_ENABLED` | Ejecutar flujo entre servicios, demostrar recuperación, idempotencia y manejo de fallos; IA real pendiente. |
| 5. Entrada común | 8 | Parcial | 4 | Parcial | 4 | `infra/azure/nginx-internal.conf`, Gateway `routes.tsv`, `front/src/api/http-client.ts:27` | La configuración mejoró, pero falta comprobar acceso público y bloqueo de puertos/rutas internas desde redes externas. |
| 6. Despliegue independiente | 15 | Parcial | 7,5 | Parcial | 7,5 | Compose raíz y nueve Dockerfiles de construcción verificados en configuración base, incluido frontend; `docker compose config` pasó | `up`, builds, healthchecks, dependencias y arranque integral no se pudieron ejecutar por falta de acceso al motor. |
| 7. Descubrimiento | 2 | Parcial | 1 | Cumple provisional | 2 | `docker-compose.yml`, URL `http://identity-service:8081` y nombres equivalentes; variables de entorno | Comprobar resolución y conectividad DNS en contenedores. |
| 8. Errores, versión, pruebas y documentación | 10 | Parcial | 5 | Parcial | 5 | `Problems.java`, rutas `/api/v1`, `README.md`, `.github/workflows/investitrack-ci.yml` | El workflow existe y contempla pruebas, pero no se confirmó ejecución exitosa en CI del commit evaluado. Verificar uniformidad real de errores. |
| 9. Seguridad entre servicios | 10 | Parcial | 5 | Parcial | 5 | `WorkloadTokens.java`, políticas JWT, proxy, `infra/verify-secrets.py` | Rechazo sin credenciales y permisos no probados dinámicamente; material histórico de `main` aún debe contenerse. |
| **Total** | **99** | | **63** | | **64** | | |

La puntuación normalizada es `63/99 × 90 = 57,27` para `main` y `64/99 × 90 = 58,18` para Azure. Demostración: **pendiente, 0 a 10**, no adjudicada. Bajo la hipótesis de que se confirme la técnica estimada, Azure obtendría 58,18, 63,18 o 68,18 sobre 100 con 0, 5 o 10 puntos de demostración. Se podrían recuperar hasta **35/99**, o **31,82/90**, si el docente reconoce todos los máximos y se superan las comprobaciones. La forma de normalizar 99 a 90 requiere validación docente.

**Flujo HTTP identificable:** Proposal consulta Identity por `/api/v1/me` y por `/internal/v1/users/{id}/status` con credenciales, y contempla límites de tiempo y errores. Report consulta Identity y proyecciones de Proposal y Project mediante `Backend/report-service/src/main/java/com/example/reportservice/infrastructure/RemoteServices.java`. Son implementaciones de clientes, no evidencias de una petición exitosa en esta auditoría.

**Identidad y frontend:** `front/src/api/oidc.ts` implementa autorización por código con PKCE; `front/src/api/auth.api.ts` solicita `/me` y `/me/permissions`, y `front/src/lib/config.ts` usa `/api/v1`. `front/src/api/http-client.ts` incorpora bearer cuando existe sesión. Estas rutas coinciden con el mapa del Gateway en los ejemplos revisados. No se probó el flujo OIDC completo ni la compatibilidad de todas las pantallas.

**Mensajería:** el Compose activa `OUTBOX_ENABLED` en Identity y `MESSAGING_ENABLED` en los demás servicios; RabbitMQ está definido. Esto resuelve la configuración por defecto del despliegue integrado, pero no demuestra entrega, recuperación, consumidores sanos o ausencia de duplicados.

## 4. Estado de los hallazgos F-01 a F-10

| Hallazgo original | Estado en `deploy/azure` | Evidencia y pendiente |
|---|---|---|
| F-01: secretos versionados | Parcial | Se retiraron del árbol actual `Backend/identity-service/.env`, `Backend/project-service/.env`, `Backend/API-gateway/.env` y `Backend/API-gateway/http/http-client.env.json`. El escaneo disponible no detectó coincidencias en 549 archivos, con límites de patrones. Persisten las ubicaciones históricas en `main` y en el historial; no hay evidencia de revocación/rotación. Ubicación sensible original: `.env` de Identity línea 4 y JWT históricos en `http-client.env.json` líneas 13, 15, 17 y 19; no se reproducen valores. Contener, identificar vigencia y rotar manualmente si aplica; gestionar historia/copias mediante procedimiento acordado. |
| F-02: falta Compose integral | Parcial | Compose raíz, Dockerfile frontend y validación sintáctica pasan. No se ha ejecutado `up` ni probado su sistema completo en esta sesión. |
| F-03: frontend demo / autenticación incompatible | Parcial | OIDC PKCE, bearer, `/api/v1` y demo desactivada en build; falta comprobar login, logout, roles y recorridos reales. |
| F-04: rutas a IA/notificaciones inexistentes | Parcial | `gateway.disabled-owners=${DISABLED_ROUTE_OWNERS:ai,notification}` en `Backend/API-gateway/src/main/resources/application.properties:17`; `RoutingConfiguration.java` devuelve 503 para propietarios deshabilitados. IA real continúa ausente y el adaptador indica 501; no afirmar RAG. |
| F-05: CI, README y reporte oficial | Parcial | README y workflow existen en Azure; ejecución CI del commit no confirmada y falta `docs/reporte-soa.md`. El workflow solo se activa para PR/push de `deploy/azure`, no para `main`. |
| F-06: aislamiento de bases no demostrado | Parcial | Inicialización configura base y rol por servicio con `REVOKE CONNECT` para `PUBLIC`; verificar roles y accesos efectivos en entorno aislado y revisar SQL. |
| F-07: eventos deshabilitados / no probados | Parcial | Compose activa mensajería y declara RabbitMQ; faltan pruebas de confirmación, reproceso y duplicados. |
| F-08: localhost y direcciones por entorno | Resuelto en configuración integrada; verificación pendiente | Compose inyecta DNS de servicio y variables. Los defaults locales siguen existiendo para otros contextos; validar resolución real y overlay. |
| F-09: seguridad y exposición sin prueba | Pendiente de verificación dinámica | Nginx y Compose restringen rutas y puertos en configuración, pero no se verificaron NSG, servidor, 401/403 ni acceso directo. |
| F-10: reporte anterior inexacto | Pendiente | `Reporte–SOA.md` permanece solo en la historia exclusiva de `main`; no se ha corregido ni creado el documento oficial. |

El escáner `infra/verify-secrets.py` busca nombres sensibles y patrones concretos como JWT o claves privadas. Su resultado limpio no demuestra que no exista ninguna contraseña incrustada, que los ejemplos sean seguros, que el historial esté limpio o que no haya credenciales comprometidas.

## 5. Validación técnica y bloqueos

Para las pruebas se reutilizó el worktree preexistente `.deploy-user-changes`, HEAD `55f3968`, cuyo **árbol Git es idéntico** al de `origin/deploy/azure` `beca67b`; estaba limpio antes y después. Se intentó crear una copia aislada en un directorio temporal, pero Windows devolvió `PermissionError` al extraer el archivo, por lo que no se usó esa copia. No se modificaron los archivos del worktree existente; las pruebas Python se ejecutaron con `-B` y `PYTHONDONTWRITEBYTECODE=1`.

| Comprobación ejecutada | Resultado real | Qué no demuestra |
|---|---|---|
| `git fetch --all --prune` | Exit 0 | No ejecuta CI ni despliega. |
| `git rev-list`, `git merge-base`, `git diff`, `git patch-id --stable` | `3 16`; ancestro `46b19ac`; parches `a7cfbea` y `55f3968` equivalentes | Patch equivalente no hace que los commits sean idénticos. |
| `docker compose -f docker-compose.yml config --quiet` desde copia equivalente, variables ficticias | Exit 0 | No arranca ni compila. |
| `docker compose -f docker-compose.yml -f infra/azure/docker-compose.public.yml config --quiet` con `PUBLIC_ORIGIN` ficticio y demás variables sintéticas | Exit 0 | No valida TLS real, disponibilidad de imágenes ni NSG. |
| Análisis de `docker compose ... config --format json` en memoria | 15 servicios de perfil predeterminado, 2 redes, 13 healthchecks y 9 Dockerfiles de contextos de build existentes; solo puertos publicados por Compose: loopback 8080 y 9000 | No comprueba que las imágenes remotas estén disponibles ni que los healthchecks pasen; perfiles opcionales no están en la cuenta. |
| Revisión de variables `${...:?}` | Se detectaron variables obligatorias para contraseñas de bases, Keycloak, clientes, RabbitMQ, MinIO, cuentas de prueba y `PUBLIC_ORIGIN`; se utilizaron valores ficticios sin imprimirlos | No acredita configuración válida de producción ni vigencia de credenciales. |
| `python -B -m unittest discover -s infra/keycloak -p 'test_*.py'` | **3 pruebas, OK** en el árbol equivalente | Pruebas con mocks; no comprueban un Keycloak real. |
| `python -B -m unittest discover -s infra/azure -p 'test_*.py'` | **3 resultados: 2 pruebas ejecutadas y 1 error de carga** (`ModuleNotFoundError: fcntl` en `test_auto_deploy`) | La suite de despliegue no fue validada; el workflow usa Ubuntu, donde debe repetirse. |
| `python -B infra/verify-secrets.py` | 549 archivos rastreados, 0 no rastreados visibles y 0 coincidencias de los patrones de esa herramienta | No cubre necesariamente todas las clases de secretos ni el historial. |
| `docker info --format '{{.ServerVersion}}'` | Error de permisos al conectar con `dockerDesktopLinuxEngine` | No se construyeron imágenes, ni iniciaron contenedores, ni se probó DNS/health. |
| Consulta HTTP a API GitHub por check-runs | `URLError` de conexión; `gh` no está instalado | CI configurado, resultado exacto del commit no confirmado. |
| Frontend / Java | No se ejecutaron builds ni suites; no hay `node_modules` en el worktree de comparación y faltó motor para integración | Se requieren dependencias y entorno aislado; ninguna compilación se declara aprobada o fallida. |

**Nota de manejo de entorno:** una primera validación de Compose por entrada estándar se lanzó desde la raíz del checkout activo, donde existe un `.env` local; Compose podría haberlo leído automáticamente. No se imprimieron valores ni se consultó su contenido. Las dos validaciones de la tabla se repitieron desde el worktree sin `.env`, con variables sintéticas. No se utilizaron credenciales de producción de forma intencional ni se realizaron cambios sobre Azure.

Las redes `backend` y `edge` permiten la resolución DNS de Compose en configuración, pero la resolución real necesita un motor. La opción `internal: true` no se declaró para ambas redes en el manifiesto examinado; distinguir ausencia de puertos publicados de un aislamiento completo de salida o de host. El Nginx de host requiere certificados locales y reglas del sistema no comprobados aquí.

## 6. Plan seguro de consolidación — propuesta, no ejecución

1. **Preparación y respaldo.** Confirmar puntas remotas y revisar worktrees y cambios no rastreados; conservar `AUDITORIA_SOA.md` y todos los artefactos locales. Identificar credenciales comprometidas y gestionar su revocación antes de ampliar distribución; nunca copiar archivos `.env`, JWT ni credenciales desde `main` a la integración. Crear respaldo verificable de configuración y bases por el procedimiento operativo autorizado, sin alterar producción durante esta fase.
2. **Rama de integración.** A partir de `origin/main`, proponer `git switch -c fix/soa-compliance origin/main` en una copia o worktree apropiado, tras revisión del estado. Registrar los hashes de ambos padres. Esto se muestra como plan; no se ha creado la rama.
3. **Merge revisado.** Proponer `git merge --no-ff origin/deploy/azure` en esa rama. El merge real de Git usa el ancestro común: aunque el diff directo marque `Reporte–SOA.md` como eliminado en Azure, ese archivo fue añadido en los commits exclusivos de `main`, por lo que no debe suponerse automáticamente que un merge lo eliminará. Confirmar resultado con `git diff`, conservar su contenido y actualizarlo después conforme a evidencias; crear `docs/reporte-soa.md` en la fase correctiva. No restaurar los `.env` históricos ni los tokens borrados en Azure.
4. **Backend y parches.** Verificar que los 25 archivos del parche `55f3968` estén presentes y probar navegación y backend. `a7cfbea` tiene el mismo `patch-id`, por lo que no se necesita un cherry-pick adicional salvo que aparezca una diferencia real tras el merge. Mantener los commits exclusivos de `main`; revisar `origin/Backend` por separado antes de considerar aportaciones adicionales.
5. **Revisión de conflictos funcionales.** Aunque los tres commits exclusivos de `main` solo tocan el reporte y por ello se esperan pocos conflictos textuales en el código, inspeccionar cambios de ruta `infraestructure` → `infrastructure`, toolchain Java 21 → 25, configuración de URL/issuer, Docker, migraciones Identity V4/V5, workflow, Keycloak, Nginx y eliminación de archivos generados y sensibles. Un merge limpio no elimina el riesgo semántico. Comprobar que no se mezclen credenciales ni se registren archivos de IDE/caché.
6. **Pruebas antes de aprobar.** En un entorno separado y con datos sintéticos: CI para `main` y rama de integración, pruebas Java y frontend, comparación OpenAPI/controladores, `docker compose config`, construcción y `up --wait`, puertos y DNS, autenticación OIDC, roles 401/403, aislamiento de bases, frontend real, mensajería y fallo/recuperación. Repetir suite de autodespliegue en Linux y comprobar casos de rechazo y rollback. Nathan conserva logs sin secretos y hash exacto del candidato.
7. **Revisión y rollback.** Revisar PR y requerir CI del commit final. La integración a `main` y el despliegue de producción deberán autorizarse por separado cuando exista un candidato verificable. Antes de producción guardar SHA e imágenes previas, configuración y respaldos probados; rollback mediante selección de imágenes y configuración previas, tras verificar compatibilidad de migraciones y plan de recuperación de datos. No revertir automáticamente migraciones ni restaurar una base sin procedimiento y autorización.

**Por qué merge completo:** Azure contiene un conjunto coherente de cambios dependientes: Compose, Java 25, seguridad, Keycloak, migraciones, frontend y automatización. Extraer commits aislados puede dejar combinaciones incompatibles; el merge preserva historia y el trabajo exclusivo de `main`. Si pruebas de integración muestran incompatibilidades o aparecen cambios nuevos en `origin/Backend`, reconsiderar selección por grupos con pruebas y revisión. Evitar copiar el árbol entero de Azure encima de `main`, que perdería el reporte exclusivo.

La automatización `infra/azure/auto_deploy.py` valida checks para el SHA y se niega a desplegar automáticamente cambios de migraciones, Dockerfile, configuración o infraestructura: esos cambios requieren revisión manual. La existencia del timer cada cinco minutos en `infra/azure/investitrack-autodeploy.timer` no prueba que esté instalado o activo en el servidor.

## 7. Correcciones restantes por integrante

Cada tarea queda propuesta para una fase posterior, sin implementarla durante esta auditoría.

| Prioridad / responsable | Archivos o componentes y acción técnica | Aceptación y evidencia |
|---|---|---|
| P0 Fernando; Nathan verifica | Revisar historial y ubicaciones F-01; inventariar credenciales expuestas sin valores, determinar si siguen activas, revocar/rotar manualmente y documentar tratamiento de historia y copias. No reintroducir `.env` en integración. | Registro sanitizado de vigencia, rotaciones/revocaciones y revisión de accesos; prueba de que las credenciales anteriores ya no autentican, cuando aplique. |
| P1 Fernando | Revisar `infra/postgres/init/001-databases.sh`, migraciones y conexiones; probar permisos mínimos y denegación de conexión/lectura cruzada por rol con bases sintéticas. | Matriz de permisos por dominio, pruebas negativas reproducibles y revisión de SQL; ninguna lectura privada ajena sin API. |
| P1 Axel y Fernando | Consolidar `docker-compose.yml`, `infra/azure/`, `front/Dockerfile`, URLs, Keycloak y migraciones según el plan; mantener ambos entornos y respaldo. | Compose validado, builds y `up --wait` en entorno limpio, healthchecks y DNS demostrados; evidencia con SHA y sin secretos. |
| P1 Axel | Revisar `front/src/api/oidc.ts`, `auth.api.ts`, `http-client.ts`, `institutional-workflow.api.ts` y `routes.tsv`; probar login PKCE, expiración, logout, errores y roles con API real. | Pruebas de recorrido y red sanitizadas que demuestren que datos no son demo y que las rutas corresponden al Gateway. |
| P1 Nathan | Revisar `.github/workflows/investitrack-ci.yml`, pruebas backend y frontend; habilitar ejecución para la futura rama y `main`, repetir suite `infra/azure` en Linux y guardar resultados por commit. | Workflow verde del SHA final, conteo de pruebas, evidencia de errores y ramas protegidas si el equipo las configura. |
| P1 Nathan y Fernando | Probar `infra/azure/nginx-internal.conf`, Gateway, roles workload y bases sin token o con rol insuficiente; verificar desde redes apropiadas sin tocar producción. | Evidencia 401/403, bloqueo de rutas internas y puerto de backend, sin tokens ni datos personales en logs. |
| P2 Fernando y Nathan | Revisar `OutboxPublisher`, consumidores y RabbitMQ; probar caídas, reintentos idempotentes, reentrega y restauración en entorno aislado. | Registros de un evento trazable, prueba de duplicados y recuperación sin pérdida; no reintentar escrituras inseguras ciegamente. |
| P2 Eduardo | Revisar `front/src/api/assistant.api.ts` y propietarios `ai` del Gateway; documentar indisponibilidad real. Si IA es obligatoria, diseñar servicio con OpenAPI, Dockerfile, límites de tiempo, autenticación y acceso a documentos por APIs autorizadas, nunca tablas ajenas. | Mientras no exista, UI y demo declaran la limitación; si se implementa, pruebas RAG, citas y denegación entre usuarios y sin token, con fuentes sintéticas. |
| P2 Nathan y Axel | Conservar y corregir `Reporte–SOA.md`, preparar `docs/reporte-soa.md`, actualizar `README.md` con comandos, arquitectura, alcance IA y resultados del SHA integrado. | Reporte en ubicación docente con referencias verificables, matriz de nueve criterios, resultados reales y limitaciones. |
| P2 Axel y Nathan | Revisar `infra/azure/auto_deploy.py`, timer y documentación; probar en Linux selección de cambios, bloqueo por infraestructura, CI fallida y rollback sin producción. | Pruebas automatizadas y procedimiento manual de publicación; no asumir que cualquier commit se despliega automáticamente. |

## 8. Riesgos que permanecen abiertos

- Las credenciales históricas pueden haber sido copiadas; sacar un archivo de la rama actual no revoca una contraseña ni borra clones, forks o commits previos.
- La puntuación de Azure no demuestra la calidad ni disponibilidad del servidor productivo. El código de proxy y de autodespliegue no prueba su instalación efectiva.
- Los contratos, autenticación, redes, protección de objetos S3, roles de base, migraciones y mecanismos de recuperación requieren pruebas en ejecución con datos ficticios.
- La funcionalidad de IA real y control de acceso RAG no existen en el árbol evaluado. Los escáneres y el resto de servicios opcionales deben evaluarse según sus perfiles y dependencias.
- La fecha y los hashes de toda evidencia futura deben registrarse para no confundir `main`, Azure y la rama de integración.
