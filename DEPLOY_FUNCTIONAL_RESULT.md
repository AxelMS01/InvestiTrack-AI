# Despliegue funcional en Azure

Fecha: 4 de diciembre de 2026.

- Pull request: https://github.com/AxelMS01/InvestiTrack-AI/pull/8
- Commit desplegado: df411c8477b80677a335344fee53798bae8ecb54
- Base anterior: 1402d6f1244eae7b981a78ff189487b45b309dd7
- CI investitrack-ci y sus trabajos: correctos. Pruebas locales: 149 frontend y 34 proposal-service correctas; lint y build del frontend correctos.
- Se compilaron secuencialmente proposal-service y frontend; se recrearon ambos con los dos archivos Compose y el perfil document-scan. La configuracion de Nginx paso la comprobacion y se recargo.
- Los servicios de Compose informaron estado saludable. HTTPS principal devolvio 200, descubrimiento OIDC 200 y propuestas sin autenticacion 401. No se realizo una prueba autenticada del nuevo flujo en produccion.
- El temporizador de despliegue automatico permanece inactivo.
- Respaldo: /home/azureuser/.investitrack-backups/pre-functional-20261204T041225Z. Contiene volcados de proposal_db y project_db, referencias a las imagenes anteriores y sumas SHA-256 verificadas. Los volcados se pudieron listar; no se ha ensayado su restauracion. Son capturas individuales, no una instantanea comun, y no hay copia externa verificada.
- Imagenes anteriores conservadas con las etiquetas investitrack-proposal-service:pre-functional-rollback e investitrack-frontend:pre-functional-rollback. Para recuperar, revisar primero el estado y las escrituras actuales; el cambio de codigo y el eventual restablecimiento de datos requieren un procedimiento controlado. No restaurar los volcados sobre bases activas sin autorizacion expresa.

Este despliegue incluye solo el avance parcial descrito en FUNCTIONAL_REDESIGN_REPORT.md. Permanecen pendientes el flujo integral, la carga contextual de evidencias y el limite uniforme de 50 MiB, la eliminacion de captura manual de IDs y la sincronizacion integral de rol unico. No se han validado los requisitos restantes en produccion.
