# Despliegue automático de Azure

El temporizador consulta `origin/deploy/azure` cada cinco minutos. Solo considera avances fast-forward en una copia de trabajo limpia y exige que el check `investitrack-ci` de GitHub Actions haya terminado correctamente para ese commit exacto. El workflow ejecuta pruebas de frontend, backend y herramientas de despliegue en GitHub. La rama debe protegerse para exigir pull requests y los checks; la mera existencia del workflow no impide a un usuario con permisos cambiarlo.

El proceso construye secuencialmente solo los servicios afectados, con recursos limitados, usando la configuración pública existente. Una compilación fallida no cambia los servicios. Para cada actualización conserva las imágenes anteriores, reinicia en orden y comprueba salud y HTTPS. Si falla intenta recuperar las imágenes anteriores; si se interrumpe o la recuperación falla, conserva `pending.json` y bloquea el siguiente intento hasta que una persona revise el estado.

Por seguridad, cambios de migraciones, infraestructura, Dockerfiles o configuración de ejecución quedan detenidos para despliegue manual. Eso incluye el propio workflow y el código del temporizador: una actualización de estos archivos debe revisarse, instalarse y desplegarse manualmente. No se restablecen bases de datos ni se eliminan volúmenes.

## Operación

La copia operativa independiente del repositorio está en `/opt/investitrack-autodeploy/auto_deploy.py`; el estado protegido se guarda en `/opt/investitrack-autodeploy`. La unidad se ejecuta como `azureuser` y usa el grupo Docker. Consultar:

```sh
systemctl status investitrack-autodeploy.timer
systemctl status investitrack-autodeploy.service
journalctl -u investitrack-autodeploy.service -n 100 --no-pager
```

Si existe `pending.json`, detener el temporizador, revisar el estado real de los contenedores, Git y las imágenes guardadas en ese archivo y planificar una recuperación. No borrar ese archivo ni restaurar bases sin entender el estado y el posible impacto en datos. No se ha automatizado una recuperación de datos.

La automatización depende de que el workflow esté publicado y que el check del commit de `deploy/azure` sea exitoso. Los errores de GitHub, ausencia de checks, una copia de trabajo sucia, historia divergente y menos de 8 GiB de disco libre detienen el proceso. La verificación HTTPS comprueba la página pública, no sustituye pruebas integrales de usuario. GitHub Actions consume recursos según la configuración y límites de la cuenta; revisar el uso de la cuenta antes de depender de ese servicio.

## Preparación inicial y verificaciones

El temporizador se instaló y habilitó en la VM; su ejecución con la revisión existente terminó sin cambios. Se verificó una compilación del frontend con límites de recursos. En un proyecto Docker aislado sin bases de datos se probó una actualización sana y la recuperación real tras un contenedor no saludable; también se probaron los bloqueos de checks, migraciones e infraestructura. La protección de la rama y el workflow siguen pendientes de publicación y comprobación en GitHub.

La primera integración del workflow y estos archivos es una modificación de infraestructura, por lo que el propio controlador la detendrá para revisión manual. Una vez publicado y superados los checks del commit exacto, actualizar manualmente la copia de `/opt/investitrack` con un avance fast-forward revisado, sin reiniciar servicios si ese commit solo contiene el workflow y la documentación de automatización. Después verificar que el temporizador reconozca la revisión actual. En adelante, los commits que cumplan las condiciones se procesan automáticamente. Los cambios posteriores del controlador operativo requieren instalación y revisión explícitas.
