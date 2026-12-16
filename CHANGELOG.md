# Changelog

Todos los cambios relevantes de este proyecto se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

### Added
- RF-02: disponibilidad por rango de fechas (`GET /availability`, público, con cotización), habitaciones libres y calendario mensual de ocupación para recepción.
- RF-03: reservas con total calculado (recargo del 20 % en temporada alta), código único `HB-XXXXXX`, consulta de las propias, cancelación sin cargo hasta 48 h antes y avance de estados por recepción.
- RF-01: el catálogo filtra también por fechas de llegada y salida.
- RF-09: restricción de exclusión en PostgreSQL contra reservas solapadas y prueba e2e de concurrencia.
- Frontend: páginas Reservar, Mis reservas y Recepción.

## [0.1.0] - 2026-12-12

### Added
- Entrega 1: backend (API) y frontend con los requisitos RF-01 y RF-04.
- Pruebas unitarias y end-to-end del backend, y pruebas del frontend.
- Workflow de integración continua con lint, pruebas y cobertura.
