# Resultados de pruebas de InvestiTrack AI

Validación local con datos ficticios y puertos ligados a `localhost`. La línea base usó `investitrack-validation`. La validación ampliada usó `investitrack-final` y `.env.final-complete` con volúmenes independientes.

| Comprobación | Línea base | Validación ampliada |
| --- | --- | --- |
| Docker Compose | 13 servicios saludables, 2 inicializadores con código 0 | 15 servicios saludables con `document-scan`, 2 inicializadores con código 0 |
| Playwright y Edge | 1 recorrido aprobado | 2 recorridos aprobados en 2,2 min |
| Vitest | 134 aprobadas en 15 archivos | 142 aprobadas en 16 archivos en 143,18 s. Ocho casos nuevos de sesión y transporte |
| Frontend | Build del perfil institucional | Build Docker, TypeScript y ESLint aprobados. Vite avisó sobre el tamaño del chunk principal |
| API Gateway | 158 pruebas aprobadas | 158 pruebas aprobadas |
| Identity | Gradle `BUILD SUCCESSFUL` | Gradle `BUILD SUCCESSFUL` |
| Proposal | 34 pruebas aprobadas | 34 pruebas aprobadas, incluida la suite con el paquete `infrastructure` |
| Project | 35 pruebas aprobadas | 35 pruebas aprobadas |
| Document | 24 pruebas aprobadas | 24 pruebas aprobadas |
| Report | 22 pruebas aprobadas | 22 pruebas aprobadas |
| Audit | 22 pruebas aprobadas | 22 pruebas aprobadas tras añadir el acceso confidencial a Identity |
| Archivos y bundle | 52 exclusiones del índice en la corrección anterior | 494 archivos rastreados y 48 nuevos visibles a Git. Metadatos e historial de 15 imágenes, clases y recursos de 7 JAR y bundle servido. Cero coincidencias |

La línea base de HTTP comprobó PostgreSQL, el acceso restringido, el outbox, la entrega del evento y la persistencia tras reiniciar Proposal y Project. Edge comprobó el flujo de aprobación y la creación de `59802581-bc7d-4d03-9897-9ea73244c5b1` desde `78a6b333-1768-4de9-b87d-797d4398692c`. En la ampliación, Edge reprodujo la creación por evento y verificó la edición de borradores, la activación de proyecto y la administración de usuarios. Las primeras ejecuciones detectaron un bloqueo de navegación por rol, una carrera de versiones, una caché de estado de escaneo y una credencial de auditoría sin configurar. Se corrigieron en el código.

El verificador ampliado terminó con código 0. Observó el evento `ad7b6ae1-3012-42f9-8aba-2da5141124ac` y el proyecto `53333fe5-ce7b-4902-8d3f-43987736eb06`. Confirmó la fila en la proyección de Report y recibió `200` al consultarla por el Gateway. Tras reiniciar RabbitMQ confirmó la reconexión del consumidor y reprodujo el evento sin duplicar el proyecto ni su registro de consumo. El proyecto se consultó con `200` después de reiniciar Proposal y Project.

El observador recibió `404` al leer y editar el proyecto y `403` al consultar los listados de administración y auditoría. El token de workload con audiencia de otro servicio recibió `401` en `/me`. Proposal devolvió `401` en su ruta interna sin credenciales. La misma ruta devolvió `404` por la entrada pública. La evidencia `f337df5f-1eef-486d-932f-49f245c0ad53` pasó el escáner con estado `CLEAN`. La autorización de descarga devolvió `404` al observador. La coordinación obtuvo `200` y el mismo SHA-256 antes y después de reiniciar MinIO.

En Edge pasó «Administración, auditoría y actualización de permisos con una sesión activa». La prueba abrió el perfil, creó una cuenta de aplicación, guardó su nombre, desactivó y reactivó la cuenta y descargó el CSV de auditoría. Un observador obtuvo y perdió el permiso de auditoría sin volver a iniciar sesión. Al adelantar el reloj del navegador, Keycloak respondió `200` al intercambio `refresh_token`. La prueba cerró ambas sesiones.

La prueba HTTP `--expiry-only` obtuvo `200` en `/me` con un JWT recién emitido. Esperó 362 segundos, incluida la tolerancia de reloj, y obtuvo `401` con `application/problem+json` al presentar el mismo JWT.

Report aceptó el trabajo `3e18a9de-5f7c-4e3a-9664-619a12bb4418`, lo terminó y entregó un CSV autorizado con la fila del proyecto esperado. Project aceptó con `201` la referencia a una evidencia escaneada en Document para la actividad `70b2aafd-469e-4d4b-84b1-b7c391f16757`.

La comprobación HTTP del informe `0e4d7ea3-bff4-43d5-90d6-9570d548357f` cargó bytes en MinIO, esperó su disponibilidad, presentó el informe y movió el proyecto `abffc530-480a-49cf-9620-da41ca082b08` a `COMPLETED` y luego a `CLOSED`. Ambas transiciones respondieron `200`.

En la última compilación, Edge aprobó el recorrido desde la propuesta `8e403cac-2dda-4e97-9004-a126a74cb986` hasta el cierre del proyecto `0a945229-cf46-4d06-a020-6c090e35cc77`. Verificó el alta y retiro de un colaborador, el responsable de una actividad, los estados de actividades e hitos y el avance de 100 %. Mostró la vista previa de la evidencia `66e9a69b-f679-4ff7-beb4-c6c3f723fb5e` y la vinculó a una actividad. Registró una publicación, descargó `informe.png` (`e0bd0d47-4bfd-42c7-9298-00080f8f12dc`), presentó el informe y descargó el CSV generado para ese proyecto. Finalmente, comprobó la restricción del observador en el proyecto.

## Reproducción en PowerShell desde un clon actualizado

Se requiere Docker Desktop con contenedores Linux y Compose v2, Python 3, Node.js 22.12 o posterior y puertos locales 8080 y 9000 disponibles. Los archivos `.env` se generan en el clon. Usa un nombre de proyecto y archivo propios para cada entorno nuevo.

```powershell
python infra/init-env.py --output .env.final-complete
$env:RATE_LIMIT_REQUESTS = '240'
docker compose --env-file .env.final-complete --profile document-scan -p investitrack-final config --quiet
docker compose --env-file .env.final-complete --profile document-scan -p investitrack-final up --build -d --wait
docker compose --env-file .env.final-complete --profile document-scan -p investitrack-final ps -a

python infra/verify-java.py API-gateway identity-service proposal-service project-service document-service report-service audit-service
npm.cmd --prefix front ci
npm.cmd --prefix front run lint
npm.cmd --prefix front run typecheck
npm.cmd --prefix front test -- --maxWorkers=2 --testTimeout=15000
npm.cmd --prefix front exec -- playwright install chromium

$env:INVESTITRACK_ENV_FILE = (Join-Path (Get-Location) '.env.final-complete')
$env:INVESTITRACK_FULL_E2E = '1'
$env:INVESTITRACK_TEST_DOCUMENT_SCAN = '1'
$env:PLAYWRIGHT_CHANNEL = 'msedge'
npm.cmd --prefix front run test:e2e -- --trace off

$env:COMPOSE_PROFILES = 'document-scan'
python infra/verify-workflow.py --env-file .env.final-complete --project investitrack-final --extended
python infra/verify-workflow.py --env-file .env.final-complete --expiry-only
python infra/verify-secrets.py --env-file .env.final-complete --project investitrack-final
docker stats --no-stream
docker compose --env-file .env.final-complete --profile document-scan -p investitrack-final ps -a
docker system df
```

Usa Edge instalado con `PLAYWRIGHT_CHANNEL=msedge` o elimina esa variable para usar Chromium descargado por Playwright. La variante `--document-id <UUID>` recibe el ID de una evidencia o informe disponible de Edge. Comprueba el acceso ajeno, descarga la versión, reinicia MinIO y compara el SHA-256. Ejecuta el verificador después de Edge porque reinicia servicios. `docker compose stop` con los mismos argumentos conserva los volúmenes.

La automatización rápida alcanzó el límite por usuario y el Gateway respondió `429`. El entorno aislado usa 240 solicitudes por minuto para recorrer todos los módulos en una misma sesión automatizada. El valor predeterminado de Compose permanece en 120. Las listas de actividades e hitos consultan sus evidencias al abrirlas. Las pruebas de navegación y formularios de Vitest también son sensibles a compilar imágenes y ejecutar Edge al mismo tiempo en este equipo. El comando las ejecuta con un margen de 15 segundos por prueba.

## Alcance de las pruebas de seguridad y resiliencia

- Los casos unitarios de sesión cubren access token vencido, renovación concurrente, refresh rechazado, 401 con recuperación, 403 con sesión preservada, cierre y descarte de solicitudes de una sesión previa. El E2E adelanta el reloj del navegador para probar la solicitud de refresh ante Keycloak.
- Las suites y el verificador comprueban las fronteras del Gateway y de los propietarios. La propagación del JWT a las APIs internas y las autorizaciones de descarga se prueban sin imprimir valores o URLs firmadas.
- Gateway comprueba reglas de método, JWT, CORS, tamaño de solicitud y respuestas de error. El perfil local usa 1 s para conectar con el servicio y 30 s para recibir respuesta. Document devuelve el límite de 50 MiB para el archivo, cuya carga se realiza contra MinIO.
- La suite Report cubre reconstrucción de proyecciones. La opción `--extended` comprueba una proyección concreta y el consumidor de Project tras reiniciar RabbitMQ. La variante de MinIO compara los bytes por SHA-256 antes y después del reinicio.
- Toda medición se tomó en una sola máquina de desarrollo. Ver [mediciones](./MEDICION_RECURSOS.md) para valores y limitaciones.
