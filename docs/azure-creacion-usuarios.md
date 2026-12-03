# Creación de cuentas: actualización y validación

Este procedimiento se debe ejecutar después de revisar y trasladar estos cambios
al checkout de Azure. La importación inicial de un realm no modifica un realm ya
existente. La configuración siguiente usa la Admin API sobre el realm instalado.
No elimina contenedores de datos ni volúmenes.

Desde el directorio del proyecto en el servidor, con el archivo `.env` y el mismo
proyecto Compose que usa la instalación existente:

```bash
git branch --show-current
python3 infra/init-env.py
export PUBLIC_ORIGIN=https://investitrack-ai.northcentralus.cloudapp.azure.com
export COMPOSE_PARALLEL_LIMIT=1
compose_public() { docker compose -f docker-compose.yml -f infra/azure/docker-compose.public.yml "$@"; }
compose_public config --quiet
compose_public --profile keycloak-setup run --rm --no-deps keycloak-admin-init
compose_public up -d --build --wait --no-deps identity-service frontend api-gateway
compose_public run --rm --no-deps identity-init
compose_public ps -a
```

El generador añade `KEYCLOAK_ADMIN_CLIENT_SECRET` únicamente si falta, y conserva
los demás valores. Restringe el acceso al `.env`. La operación de configuración
usa por defecto `KC_BOOTSTRAP_ADMIN_USERNAME` y `KC_BOOTSTRAP_ADMIN_PASSWORD` solo
para configurar el cliente; Identity Service utiliza exclusivamente la cuenta de
servicio. Si el administrador de bootstrap ya no existe, proporciona en la
sesión `KEYCLOAK_SETUP_ADMIN_USERNAME` y `KEYCLOAK_SETUP_ADMIN_PASSWORD` con una
cuenta autorizada en el realm master. Evita escribir la contraseña en el historial
del shell. El proceso falla si encuentra un cliente incompatible o roles inesperados.
En Keycloak 26.8.2 asigna el alcance incorporado `kc-admin-api` y verifica el
acceso de la cuenta de servicio antes de terminar. También añade al perfil de
usuario el atributo `investitrackOperation`, accesible solo a administradores,
necesario para identificar de forma segura las cuentas que deben compensarse.
El proceso comprueba la configuración existente y se detiene si encuentra
permisos incompatibles; conserva los demás atributos del perfil.
También comprueba que el realm no permita correos duplicados; si esa opción está
habilitada, detiene la configuración para que un administrador revise las cuentas
existentes y la política antes de cambiarla.
La configuración es repetible, pero cambiar el secreto en `.env` rota el secreto
del cliente: reinicia Identity Service en la misma ventana. Conserva tanto el
secreto como el respaldo de la base de datos durante una recuperación.

Para una instalación nueva, ejecuta los comandos hasta `keycloak-admin-init` antes de
`docker compose up --build -d --wait`; el servicio `identity-init` necesita el
cliente configurado para verificar las cuentas iniciales. El servicio Identity
usa `http://keycloak:8080` únicamente dentro de la red privada de Compose. La URL
pública, HTTPS y los parámetros del proxy deben conservar la configuración propia
del despliegue.

El diario `keycloak_provisioning` conserva identificador de operación y nombre de
usuario, nunca contraseñas. El proceso vuelve a consultar periódicamente entradas
pendientes, y solo elimina una cuenta que lleve el marcador de esa operación.
Las entradas pendientes no se purgan automáticamente; revísalas y define una
política de retención después de investigar la operación. Un `PENDING` no indica
por sí solo que aún exista una cuenta huérfana. Si PostgreSQL o Keycloak no están
disponibles, la reconciliación se reintentará cuando vuelvan a estarlo.

El rol inicial se asigna tanto en Identity como en Keycloak, porque el gateway
exige roles en el token para algunas rutas. Los cambios posteriores de roles en
Identity no están sincronizados con Keycloak en esta fase; deben coordinarse
manualmente hasta implementar esa sincronización y requieren un token nuevo.

La migración V5 añade `keycloak_state_sync` para reintentar cambios de estado y
`keycloak_logout_sync` para reintentar el cierre de sesiones tras un posible
restablecimiento de contraseña. Ninguna tabla guarda contraseñas. Si la API
devuelve `KEYCLOAK_SYNC_PENDING`, el perfil ya se actualizó y el cambio de
Keycloak sigue pendiente. `PASSWORD_RESET_UNCERTAIN` significa que no pudo
confirmarse el resultado: la contraseña podría haber cambiado y se reintentará
el cierre de sesiones. Los JWT ya emitidos pueden seguir siendo válidos hasta
su vencimiento.

## Validación posterior

Ejecuta las pruebas del servicio con Docker disponible o con una base de datos
**exclusiva de pruebas** (`IDENTITY_TEST_DATABASE_URL`), nunca la de producción:

```bash
cd Backend/identity-service
./gradlew test
cd ../../front
npm ci
npm run typecheck
npm test
```

En un entorno de prueba que reproduzca Azure, comprueba manualmente: creación
por un administrador, que el sujeto almacenado coincide con `sub` en un token
firmado, primer ingreso y cambio obligatorio de contraseña, rol y permisos,
acceso de usuarios existentes, rechazo a usuarios sin permisos y a usuario o
correo duplicados. Induce por separado un fallo de Keycloak y un fallo de
persistencia; confirma que el usuario sin perfil se elimina o queda registrado
para reintento y que ninguna contraseña aparece en logs, respuestas, eventos ni
tablas de Identity. No uses cuentas reales para estas pruebas. Comprueba también
el arranque de `identity-init` con los usuarios existentes y sin duplicados.

En una pila de pruebas aislada con Keycloak e Identity iniciados y el cliente
configurado, ejecuta esta comprobación. **Crea un usuario de prueba y no lo
elimina**; no debe utilizarse en el realm productivo:

```bash
docker compose --profile creation-test run --rm --no-deps identity-creation-check
```

La comprobación usa los formularios HTTP de Keycloak y Authorization Code con
PKCE para cambiar la contraseña y comprobar el token y su correspondencia con
Identity. No sustituye la validación visual del flujo completo en el navegador.
