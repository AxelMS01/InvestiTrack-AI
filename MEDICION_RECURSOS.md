# Medición local de recursos

Muestras de `docker stats --no-stream`, `docker compose ps -a`, `docker inspect` y `docker system df`. La línea base usa `investitrack-validation`. Las columnas de validación usan `investitrack-final` con `document-scan`. La última muestra se tomó durante la ejecución de Edge y Vitest en la misma máquina. RAM en MiB y CPU como porcentaje instantáneo de un núcleo.

| Contenedor | RAM base | CPU base | RAM validación | CPU validación | RAM durante prueba | CPU durante prueba | PIDs durante prueba |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Nginx | 11,01 | 9,35 | 10,58 | 0,00 | 10,74 | 0,62 | 13 |
| Frontend | 11,11 | 0,07 | 11,67 | 0,00 | 10,30 | 0,28 | 13 |
| Gateway | 254,60 | 3,03 | 245,00 | 0,19 | 248,70 | 12,34 | 42 |
| Identity | 246,00 | 0,37 | 237,30 | 0,54 | 243,40 | 17,58 | 44 |
| Proposal | 341,00 | 27,53 | 359,50 | 25,96 | 366,70 | 0,45 | 49 |
| Project | 255,20 | 23,72 | 268,10 | 0,40 | 276,00 | 0,58 | 47 |
| Document | 258,10 | 0,61 | 263,70 | 0,72 | 264,50 | 0,35 | 34 |
| Report | 252,00 | 6,31 | 233,00 | 0,32 | 235,60 | 0,36 | 54 |
| Audit | 249,10 | 17,79 | 226,50 | 19,25 | 232,00 | 97,10 | 48 |
| Keycloak | 690,90 | 1,98 | 598,10 | 0,36 | 614,60 | 0,27 | 63 |
| PostgreSQL | 175,10 | 24,82 | 180,50 | 0,58 | 175,30 | 3,42 | 68 |
| RabbitMQ | 128,50 | 2,51 | 175,10 | 220,39 | 106,80 | 1,89 | 45 |
| MinIO | 81,61 | 0,04 | 80,94 | 14,91 | 82,54 | 0,07 | 17 |
| ClamAV | — | — | 817,70 | 19,90 | 818,20 | 0,01 | 5 |
| Escáner | — | — | 20,19 | 0,02 | 22,57 | 0,00 | 1 |
| **Total** | **2954,23** | **118,13** | **3727,88** | **303,54** | **3707,95** | **135,32** | **543** |

`docker compose ps -a` registró 15 servicios saludables y `identity-init` y `minio-init` en `Exited (0)`. En la inspección tras actualizar el frontend, los contenedores indicaban `RestartCount=0`. El contador refleja reinicios gestionados por Docker en la vida de ese contenedor. El verificador programa reinicios explícitos después de la muestra.

| Servicio | Tiempo de inicialización de la aplicación informado en logs |
| --- | ---: |
| Keycloak | 33,323 s |
| Gateway | 6,408 s |
| Identity | 7,804 s |
| Proposal | 19,757 s |
| Project | 9,704 s |
| Document | 10,572 s |
| Report | 9,793 s |
| Audit | 15,190 s |

Los tiempos corresponden al proceso de aplicación. La medición incluyó un arranque escalonado por dependencias y reconstrucción de frontend. Para los demás contenedores se comprobó `StartedAt` y salud. Queda sin medir el tiempo de disponibilidad de cada dependencia en un arranque frío único.

| `docker system df` | Línea base | Validación ampliada |
| --- | ---: | ---: |
| Imágenes de todo Docker | 4,268 GB | 5,715 GB |
| Contenedores de todo Docker | 357,4 MB | 536,1 MB |
| Volúmenes locales de todo Docker | 277,5 MB | 593,7 MB |
| Caché de compilación | 11,01 GB | 13,42 GB |

ClamAV y el consumidor añadieron unos 838 MiB en la muestra. El escáner es optativo para que el desarrollo del flujo principal pueda arrancar con el perfil base. Keycloak y ClamAV concentraron la memoria por contenedor. RabbitMQ llegó a 220,39 % en una muestra y descendió a 1,89 % en otra. Audit alcanzó 97,10 % durante la prueba. Las muestras sirven para identificar dónde medir bajo carga sostenida, con latencia de API, retraso de colas y memoria del host. La capacidad de alojamiento y el rendimiento bajo concurrencia quedan por medir. El bundle principal generado por Vite fue 528,51 kB, 162,63 kB con gzip.
