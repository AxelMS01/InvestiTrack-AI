# Revisión de perfiles con sujetos ausentes

`check-profile-subjects.py` compara dos inventarios CSV y no modifica Keycloak ni
PostgreSQL. Es una ayuda para investigar perfiles antiguos; no crea cuentas ni
repara asignaciones y no demuestra por sí sola que un sujeto no exista.

1. Obtén en una ventana controlada un inventario completo de `app_user`, con
   encabezados `identity_id,identity_subject` (por ejemplo, mediante una consulta
   de solo lectura equivalente a `SELECT id AS identity_id, identity_subject FROM
   app_user`).
2. Obtén del realm **instalado**, no del archivo de importación inicial, un
   inventario completo y paginado de los identificadores de usuarios Keycloak,
   en CSV con encabezado `keycloak_id`. Incluye usuarios deshabilitados y
   federados. Confirma que todas las páginas se hayan recuperado. Un inventario
   parcial produce falsos positivos; los archivos de importación del repositorio
   no representan necesariamente un realm persistente existente.
3. Protege los archivos y ejecuta, con Python 3:

   ```sh
   python infra/keycloak/check-profile-subjects.py perfiles.csv keycloak.csv > candidatos.csv
   ```

El CSV de salida enumera solo sujetos ausentes del inventario suministrado.
Antes de cualquier reparación, comprueba directamente cada ID en el realm y
verifica la identidad de la persona y la correspondencia con `sub` en un token
válido. Un correo coincidente por sí solo no prueba que dos cuentas pertenezcan
a la misma persona. Acuerda y audita cualquier reparación manual y preserva los
perfiles y sus referencias. Los inventarios y el reporte contienen identificadores
personales: guárdalos de forma protegida y no los subas al repositorio.

Esta herramienta no resuelve cuentas huérfanas creadas por fallos durante el
registro; ese flujo requiere un mecanismo de reconciliación persistente propio.
