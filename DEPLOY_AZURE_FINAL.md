# InvestiTrack AI en Azure: registro de despliegue

Estado al 2 de diciembre de 2026: **versión 1ef6739 desplegada, HTTPS y autenticación pública verificados**. La administración de cuentas pasó pruebas funcionales aisladas; quedan pendientes las pruebas integrales en producción.

## Destino y acceso

- URL prevista: https://investitrack-ai.northcentralus.cloudapp.azure.com
- DNS resolvió a `52.162.204.11`. HTTPS público responde con un certificado válido de Let's Encrypt, con vencimiento el 3 de marzo de 2027; HTTP redirige a HTTPS. El puerto 80 permite la validación ACME y el temporizador de Certbot está activo. El registro se realizó sin correo de aviso de vencimiento.
- En `/opt/investitrack`, `deploy/azure` está limpio y apunta a `1ef67393b2e5676ab911549a4effeab90f79a5bf`. Los 15 servicios principales están saludables y los dos servicios de inicialización terminaron con código 0. Nginx y MinIO de Docker escuchan solamente en 127.0.0.1; PostgreSQL y RabbitMQ no publican puertos al host.
- Nginx y Certbot están instalados en el host. Nginx termina TLS, sirve el desafío ACME y pasa el tráfico de la aplicación al Nginx interno. La ruta del bucket privado `documents` conserva el host, la ruta y la consulta para firmas S3. UFW está inactivo. No se ha inspeccionado el grupo de seguridad de red de Azure.
- Muestra posterior al despliegue: 7,7 GiB de RAM, 4,4 GiB usados y 3,3 GiB disponibles; swap de 4 GiB con 524 KiB usados; disco raíz de 123 GiB, con 19 GiB usados.

## Repositorio local

- Los commits `8f5b973` (HTTPS) y `1ef6739` (cuentas) se publicaron en `origin/deploy/azure` y se desplegaron en la VM. La rama de trabajo local conserva las modificaciones ajenas al despliegue.
- Los archivos locales `.env` comprobados están ignorados por Git. El verificador local de secretos informó cero coincidencias en 517 archivos rastreados y 13 nuevos visibles; esto no es una auditoría completa del historial ni una garantía de ausencia de secretos.
- El Compose base conserva valores de desarrollo. En Azure se aplica `infra/azure/docker-compose.public.yml` con `PUBLIC_ORIGIN=https://investitrack-ai.northcentralus.cloudapp.azure.com`; el overlay configura `KC_HOSTNAME`, los siete emisores OIDC, CORS y el endpoint S3 público, conservando JWKS y healthchecks internos.
- El cliente de servicio dedicado para administración de usuarios está configurado en el realm persistente. La credencial se añadió al `.env` existente sin reemplazar sus valores. Las migraciones V4 y V5 figuran aplicadas correctamente.

## Pruebas ejecutadas

- `python -m unittest discover -s infra/keycloak -p 'test_*.py'`: 3 pruebas aprobadas.
- `npm run typecheck`: aprobado.
- `npm test`: 17 archivos y 144 pruebas aprobadas, ejecutadas fuera del aislamiento después de que este impidiera iniciar esbuild.
- `git diff --check`: sin errores de espacios; Git mostró avisos de conversión de finales de línea.
- En el servidor, el verificador de secretos informó cero coincidencias en 517 archivos rastreados, metadatos e historial de 15 imágenes, siete JAR y bundle. Su búsqueda es limitada y no verifica el historial completo de Git ni demuestra que no haya exposición previa.
- Una revisión heurística del historial Git disponible en el servidor encontró cuatro cadenas JWT en el antiguo `Backend/API-gateway/http/http-client.env.json` (commits `da45c01` y `da70935`). Sus metadatos indican vencimiento el 20 de noviembre de 2026. Los valores actuales de las variables sensibles examinadas no aparecieron en ese historial; el análisis no descarta otras credenciales históricas. Tratar los tokens como expuestos y revisar la revocación de sesiones o credenciales relacionadas antes de la publicación, sin reutilizarlos.
- El realm persistente `investitrack` fue actualizado a `sslRequired=external` y se añadieron las redirecciones públicas al cliente de navegador. El bucket `documents` informa política privada. Las redirecciones de localhost anteriores siguen presentes y deben revisarse como decisión de seguridad antes de retirarlas.
- La página pública devolvió HTTPS 200, HTTP redirigió con 301, `/admin/` devolvió 404 y una petición anónima al bucket devolvió 403. Chrome de este equipo abrió la página de login sin solicitudes HTTP mixtas durante la visita. La renovación simulada de Certbot pasó. La ruta de descubrimiento OIDC anuncia el emisor HTTPS correcto.
- Un flujo HTTP real con una cuenta sintética existente verificó Authorization Code con PKCE, una petición autenticada al gateway e Identity, renovación del token y cierre de sesión. No es una prueba visual de navegador.
- Un objeto sintético se subió y descargó mediante URLs firmadas HTTPS; después se eliminó. Esto verifica el proxy S3 con firma SigV4, pero aún no el flujo de documentos de la aplicación.
- En Keycloak e Identity aislados y con datos sintéticos pasaron la creación de cuenta, duplicados, rechazo a un usuario sin permisos, primer ingreso y cambio de contraseña, coincidencia del sujeto, desactivación, reactivación y restablecimiento. Un fallo inducido de PostgreSQL ejecutó la compensación y no dejó la cuenta huérfana. La suite de Identity pasó contra PostgreSQL temporal y las pruebas específicas de reintento también pasaron; el gateway del commit propuesto pasó 159 pruebas. La compilación del frontend del commit propuesto pasó usando dependencias locales ya instaladas. Una ejecución de frontend tuvo un timeout en una prueba de rúbricas; su repetición aislada pasó.
- Se construyeron en Azure las tres imágenes del commit desplegado (Identity, gateway y frontend) con límite de recursos; se conservaron las etiquetas anteriores como `pre-1ef6739`. `npm audit` informó 14 alertas en el conjunto de dependencias, dos altas en dependencias de producción (`react-router` y `react-router-dom`). Las dos alertas directas publicadas de React Router describen modos Framework/RSC y procesamiento SSR; la aplicación usa Vite como SPA, por lo que su aplicabilidad directa no está demostrada. Mantener la actualización de dependencias como pendiente y volver a evaluar: [contaminación de prototipos](https://github.com/advisories/GHSA-qhgm-jj2j-75wj), [denegación de servicio SSR](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f).
- Tras el despliegue se verificaron las migraciones V4 y V5, la inicialización idempotente de cuentas, los 15 servicios saludables, HTTP 301 y HTTPS 200. Se repitió el flujo público de Authorization Code con PKCE, consulta autenticada, renovación y cierre de sesión con resultado satisfactorio.
- De seis sujetos de Identity, uno no aparece en la tabla local de Keycloak y la consulta administrativa directa devolvió 404. El perfil está activo y tiene el rol ADMIN. No se ha cambiado; requiere investigación y verificación de identidad antes de cualquier reparación.
- No se ejecutaron las demás pruebas integrales de producción ni una prueba visual de inicio de sesión con una persona en otra computadora.

## Respaldo y recuperación provisional

Se detuvieron los servicios que escriben datos y después se reiniciaron y verificaron. El respaldo protegido está en `/opt/investitrack-backups/20261203T014532Z`; contiene copias lógicas de ocho bases PostgreSQL, roles globales, archivos de configuración del proyecto y del Nginx del host y archivos de los volúmenes de MinIO y RabbitMQ. Contiene secretos y datos sensibles: mantener permisos restrictivos, no subirlo a Git y conservar una copia cifrada fuera de la VM. Las sumas SHA-256 coinciden.

Las ocho bases se restauraron con éxito en un PostgreSQL temporal sin red usando `--no-owner --no-acl`: esto verifica la restauración del contenido, pero no la recuperación completa de usuarios, permisos y conectividad. Los archivos de MinIO y RabbitMQ se extrajeron y compararon, incluidos propietario y permisos. Ambos servicios arrancaron sin red a partir de copias restauradas; MinIO informó que el bucket seguía privado y RabbitMQ respondió a su diagnóstico de ejecución. No se ha ensayado la recuperación integral de la aplicación ni hay respaldo externo verificado.

Antes de las migraciones se creó además `/opt/investitrack-backups/pre-1ef6739-20261203T040311Z`, con volcados de Identity y Keycloak verificados con `pg_restore --list`, sumas SHA-256 y copia protegida del `.env`. Cada volcado es consistente individualmente; las dos bases no se capturaron en una transacción común. La carpeta también conserva la configuración Azure anterior al código rastreado.

Para un rollback de código y configuración, primero identificar la revisión y el estado exactos previos, detener los cambios y conservar los datos actuales; revisar las diferencias antes de recuperar el commit `e9d56a8` y la configuración archivada. Una recuperación de datos requiere restaurar primero en volúmenes y bases nuevos y aislados, verificar integridad, propietarios, roles, colas y funcionamiento, y planificar una ventana de corte antes de sustituir cualquier dato activo. No ejecutar restauraciones sobre los volúmenes o bases existentes sin autorización expresa: podrían descartar cambios posteriores al respaldo. El rollback completo sigue pendiente de ensayo.

## Pendientes y recuperación

Quedan pendientes una copia externa del respaldo, la revisión completa de las credenciales históricas y el ensayo integral de recuperación y rollback. La implementación funcional de usuarios está desplegada y se probó de forma aislada; faltan pruebas integrales de producción. El perfil ADMIN sin cuenta Keycloak no se modificó y puede contar para la protección del último administrador: verificar su identidad antes de quitar permisos a otros administradores. Los cambios posteriores de roles de Identity no se sincronizan automáticamente a Keycloak. Los JWT ya emitidos pueden seguir siendo válidos hasta su vencimiento. Los servicios temporales de Keycloak e Identity se detuvieron; el PostgreSQL de pruebas en memoria permanece accesible solo en el loopback de la VM para conservar las bases de ensayo.

Para operar la configuración pública desde `/opt/investitrack`, exportar `PUBLIC_ORIGIN=https://investitrack-ai.northcentralus.cloudapp.azure.com` y usar ambos archivos: `docker compose -f docker-compose.yml -f infra/azure/docker-compose.public.yml ...`. Usar solo el Compose base en un `up` posterior puede revertir estas opciones. La renovación tiene un hook de despliegue que recarga Nginx.

Para detener el cómputo sin borrar los discos, usar la opción de detener y desasignar la VM en Azure Portal cuando se autorice una ventana de mantenimiento. Antes de reiniciar, revisar la IP pública y el DNS, y después comprobar servicios, HTTPS y acceso. El respaldo externo, la recuperación completa y las pruebas integrales siguen pendientes; no se debe tratar este registro como una validación integral de producción.
