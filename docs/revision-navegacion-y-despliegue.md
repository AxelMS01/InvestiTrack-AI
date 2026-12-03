# Revisión de navegación y despliegue automático

## Navegación institucional

- `/usuarios` muestra el directorio y `/usuarios/nuevo` muestra el formulario de alta: sus componentes son distintos. El enlace «Volver a usuarios» del formulario lleva al directorio deliberadamente.
- `/administracion/roles` reutilizaba la vista de usuarios sin indicar el propósito. La modificación local cambia el título y la acción para seleccionar una cuenta y administrar sus roles.
- `/administracion/configuracion` y `/perfil` abren el mismo perfil. No hay una pantalla institucional separada de preferencias administrativas.
- `/reportes` y `/reportes/exportacion` comparten la pantalla de reportes y exportaciones.
- Las rutas de rúbrica, resultados y decisión de una evaluación comparten el detalle de la evaluación; actividades, nueva actividad e hitos comienzan seleccionando un proyecto. Las rutas de versiones de documentos comparten el detalle del documento.

Estas coincidencias son de componentes configurados en el router, no necesariamente redirecciones HTTP. Antes de dividir las pantallas restantes conviene definir qué contenido y operaciones debe tener cada una; duplicar las páginas actuales no añadiría esas funciones.

## Motivo de desactivación

Identity guarda el motivo en `user_status_history`, pero Keycloak deshabilita la cuenta y rechaza el inicio de sesión antes de que la aplicación reciba una identidad autenticada. Un endpoint público que devuelva el motivo a partir del nombre de usuario expondría información a cualquiera que conozca o adivine ese nombre. Mostrarlo de forma privada requiere un canal que verifique a la persona: por ejemplo, una extensión de autenticación de Keycloak que verifique todos los factores configurados y muestre el motivo sin emitir una sesión, con protección contra fuerza bruta, o un mensaje a una dirección verificada. El servicio de notificaciones está deshabilitado en la configuración actual y no se ha verificado un proveedor de correo de producción.

## Actualizaciones automáticas

La VM dispone de `systemd`, Docker Compose y acceso de lectura al repositorio por HTTPS. Es viable un temporizador local que consulte únicamente la rama `deploy/azure`; no necesita abrir SSH a los ejecutores de GitHub. Un commit solo será visible para la VM después de publicarse en esa rama.

### Flujo de ramas propuesto

1. Actualizar las referencias con `git fetch origin` y crear cada rama de trabajo desde `origin/deploy/azure`, por ejemplo `git switch -c feature/nombre origin/deploy/azure`. Si hay cambios locales sin confirmar, conservarlos y revisarlos antes de cambiar de rama.
2. Desarrollar y confirmar los cambios en la rama de trabajo; subir esa rama y abrir un pull request hacia `deploy/azure`.
3. Ejecutar las pruebas y revisar el pull request antes de integrarlo. Configurar la protección de `deploy/azure` y los checks obligatorios cuando se disponga de permisos de administración en GitHub.
4. Tras integrar el pull request, la versión publicada en `deploy/azure` será la candidata para producción. Cuando exista y se haya probado la automatización, la VM detectará el nuevo commit de esa rama y lo desplegará; hasta entonces se usa el procedimiento manual.

`git fetch` solo descarga referencias: no integra cambios ni los despliega. La integración se realiza mediante el pull request. La rama local `deploy/azure` estaba dos commits detrás de `origin/deploy/azure` al revisar este flujo; usar la referencia remota actualizada como punto de partida y no confundir ese atraso local con el estado del servidor.

Antes de habilitarlo, el mecanismo debe comprobar que el árbol esté limpio y el avance sea fast-forward, ejecutar pruebas y compilación aisladas, conservar imágenes y configuración previas, usar siempre el overlay HTTPS, guardar respaldos adecuados para cambios de datos, desplegar con límites de recursos, comprobar salud y registrar errores. Debe detenerse ante cambios que requieran intervención o migraciones cuya recuperación no esté probada. Las credenciales no deben incorporarse al repositorio. Los reintentos, la recuperación y los cambios de configuración deben probarse en un entorno aislado; las migraciones de base de datos no pueden revertirse simplemente volviendo a una imagen anterior.

No se ha instalado ni habilitado un temporizador, ni se ha establecido una canalización automática. Hasta verificarla, las actualizaciones requieren despliegue manual.
