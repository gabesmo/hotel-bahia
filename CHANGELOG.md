# Changelog

Todos los cambios relevantes de este proyecto se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

## [1.0.0] - 2026-12-16

Versión de entrega final: el sistema completo (RF-01 a RF-09) desplegado en la URL pública.

### Added
- RF-06: el check-in exige la habitación disponible y la pasa a ocupada; el check-out la deja en limpieza.
- RF-06: cambio de habitación con historial y motivo, conservando el precio pactado.
- RF-06: cuenta de la estadía (hospedaje + consumos) en la API y en PDF, para recepción y para el propio huésped.
- RF-05: catálogo de dotación y minibar, existencias por habitación, reposición y alertas de existencias bajas.
- RF-05: los consumos del minibar descuentan existencias y se cargan a la cuenta, sin quedar en negativo bajo concurrencia.
- Frontend: páginas Estadía (cuenta, minibar y cambio de habitación) y Dotación; aviso de existencias bajas en Recepción y descarga de la cuenta en Mis reservas.
- RF-07: panel administrativo con ocupación diaria, ingresos por mes (hospedaje, penalidades y consumos) y reservas por estado (`/reports/*`, solo administrador).
- Frontend: página Panel con indicadores, gráficos accesibles (teclado y tabla de datos) y filtro por mes.

## [0.3.0] - 2026-12-16

### Added
- Despliegue continuo activo: cada merge a `main` construye la imagen, la despliega en AWS (EC2, S3 y CloudFront) y verifica el resultado con un smoke test.
- Rollback manual a una versión anterior disponible sobre el mismo despliegue.
- README con la URL pública, el monitor de disponibilidad y cómo se entrega una versión.

## [0.2.0] - 2026-12-16

### Added
- RF-02: disponibilidad por rango de fechas (`GET /availability`, público, con cotización), habitaciones libres y calendario mensual de ocupación para recepción.
- RF-03: reservas con total calculado (recargo del 20 % en temporada alta), código único `HB-XXXXXX`, consulta de las propias, cancelación sin cargo hasta 48 h antes y avance de estados por recepción.
- RF-01: el catálogo filtra también por fechas de llegada y salida.
- RF-09: restricción de exclusión en PostgreSQL contra reservas solapadas y prueba e2e de concurrencia.
- Frontend: páginas Reservar, Mis reservas y Recepción.
- Dockerfile multi-etapa del backend (imagen sin privilegios, con HEALTHCHECK y versión y commit inyectados).
- `compose.yaml` para levantar base de datos, API y frontend con `docker compose up`.
- Workflows de despliegue continuo (`cd.yml`) y de rollback (`rollback.yml`), desactivados hasta configurar la infraestructura.

## [0.1.0] - 2026-12-12

### Added
- Entrega 1: backend (API) y frontend con los requisitos RF-01 y RF-04.
- Pruebas unitarias y end-to-end del backend, y pruebas del frontend.
- Workflow de integración continua con lint, pruebas y cobertura.
