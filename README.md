# Hotel Bahía — Sistema de Gestión Hotelera

Proyecto final de Desarrollo de Software II (Univalle, sede Tuluá). Aplicación web para ver
habitaciones, consultar disponibilidad, reservar, administrar el inventario y operar la recepción,
entregada con integración y despliegue continuos.

- **URL pública:** https://dz5tqtywp0f4t.cloudfront.net
- **API:** https://api-44-210-220-19.sslip.io/health
- **Monitor de disponibilidad:** https://stats.uptimerobot.com/FusMgjbsUK
- **Versión actual:** 1.0.0 (entrega final)

| Integrante | Responsabilidad |
| --- | --- |
| Gabriel Esteban Burbano Mora | Backend (NestJS) y frontend (Angular) |
| Miguel Sanclemente | Despliegue en AWS |
| Rigoberto Ospina | Pipelines (CI, releases, CD) |

## Estructura

```
backend/    API NestJS 12 (ESM) + TypeORM + PostgreSQL
frontend/   Angular 22 (standalone, signals, sin zone.js)
```

## Estado por entrega

| Entrega | Requisito | Estado |
| --- | --- | --- |
| 1 | RF-01 catálogo con filtros (fechas, huéspedes, tipo, precio) | ✅ |
| 1 | RF-04 CRUD de tipos y habitaciones con estado operativo | ✅ |
| 1 | Pruebas unitarias + e2e, ESLint, cobertura de ramas ≥ 70 % | ✅ backend 88 % ramas |
| 2 | RF-08 login JWT por rol, migraciones y semilla (3 tipos, 15 habitaciones) | ✅ adelantado |
| — | `/health`, `/version`, `/metrics`, logs JSON, versión y commit en el frontend | ✅ |
| 2 | RF-02 disponibilidad por rango y calendario mensual de ocupación | ✅ |
| 2 | RF-03 reservas: total con temporada alta, código único, cancelación | ✅ |
| 3 | RF-09 sin doble reserva bajo concurrencia (prueba e2e con 10 peticiones simultáneas) | ✅ adelantado |
| 3 | RF-05 dotación por habitación, minibar cargado a la cuenta y alerta de existencias bajas | ✅ |
| 3 | RF-06 check-in, check-out, cambio de habitación y cuenta (hospedaje + consumos) en PDF | ✅ |
| 3 | RF-07 panel administrativo: ocupación diaria, ingresos por mes y reservas por estado | ✅ |
| 3 | CD a AWS con smoke test y rollback | ✅ |
| Final | Sistema completo en la URL pública, documentación y versión 1.0.0 | ✅ |

### Reglas de negocio de las reservas

- **Fechas:** se cuentan noches; la salida debe ser posterior a la llegada, sin fechas pasadas (hora de Colombia), máximo 30 noches y hasta 730 días de anticipación. El día de salida de una reserva puede ser el de llegada de otra.
- **Temporada alta:** del 15 de diciembre al 15 de enero y del 15 de junio al 31 de julio; cada noche en ese periodo tiene un **recargo del 20 %**. El total queda guardado en la reserva (si luego cambia la tarifa, las reservas hechas no cambian).
- **Cancelación:** sin cargo hasta **48 horas antes** de la llegada (15:00); después se cobra **la primera noche**. Se pueden cancelar las reservas Pendientes o Confirmadas.
- **Estados:** Pendiente → Confirmada → En curso (check-in, desde el día de llegada) → Finalizada; o Cancelada. Recepción avanza los estados.
- **Concurrencia (RF-09):** una restricción de exclusión de PostgreSQL (`btree_gist`) impide que dos reservas activas de la misma habitación se solapen; la API responde **409** a la que llega tarde.

### Reglas de negocio de recepción y dotación

- **Check-in:** la habitación debe estar **Disponible** (si está en limpieza, recepción la marca como disponible primero) y pasa a **Ocupada**. El **check-out** la deja **En limpieza**.
- **Cambio de habitación:** para reservas Pendientes, Confirmadas o En curso. Se **conserva el precio pactado**, la habitación nueva debe admitir a los huéspedes y no estar reservada en esas fechas. Si el huésped ya está alojado, la nueva debe estar Disponible: pasa a Ocupada y la anterior a En limpieza. Cada cambio queda registrado con su motivo.
- **Dotación:** cada habitación tiene existencias de dotación (toallas, kit de aseo; no se cobran) y de minibar. Al crear un producto o una habitación se dota con la cantidad inicial. Hay alerta cuando las existencias llegan al umbral del producto.
- **Minibar:** solo durante una estadía En curso. El consumo descuenta las existencias de la habitación actual y se carga a la cuenta con el precio del momento; nunca deja existencias negativas, ni con consumos simultáneos.
- **Cuenta:** hospedaje (noches × tarifa + recargo) + consumos, descargable en PDF por recepción y por el propio huésped. Si la reserva se canceló, la cuenta solo tiene la penalidad (si la hubo).

### Indicadores del panel administrativo (RF-07)

Solo el administrador ve el panel (`/panel`). Se elige un mes y todo se recalcula para ese mes (los ingresos, para su año).

- **Ocupación diaria:** habitaciones con una reserva confirmada, en curso o finalizada que cubre esa noche, sobre el total de habitaciones. Las pendientes y canceladas no cuentan.
- **Ingresos por mes:** hospedaje de las reservas confirmadas, en curso o finalizadas (en el mes de llegada), penalidades de cancelación (en el mes en que se canceló) y consumos del minibar (en el mes del consumo), todo en hora de Colombia.
- **Reservas por estado:** las reservas que llegan en el mes, agrupadas por estado.
- Cada gráfico tiene su tabla con los mismos datos.

## Desarrollo local

Requisitos: Node 24 y npm 11. Docker es opcional.

```bash
# 1. Base de datos (sin Docker: PostgreSQL embebido en backend/.pgdata)
cd backend && npm ci && npm run db:dev

# 2. API (otra terminal): copia la plantilla y completa JWT_SECRET y las SEED_*_PASSWORD
cp .env.example .env
npm run start:dev            # http://localhost:3000

# 3. Frontend (otra terminal)
cd frontend && npm ci && npm start   # http://localhost:4200
```

Usuarios semilla (solo se crean si su contraseña está en `.env`): `admin@hotelbahia.test`,
`recepcion@hotelbahia.test`, `huesped@hotelbahia.test`.

## Ejecutar con Docker

```bash
cp backend/.env.example backend/.env   # completa JWT_SECRET y las contraseñas SEED_*
docker compose up --build
```

- API: http://localhost:3000/health
- Web: http://localhost:4200

Para detener todo: `docker compose down` (añade `-v` para borrar también la base de datos local).

### Pruebas

| Comando (en `backend/`) | Qué hace |
| --- | --- |
| `npm run lint` | ESLint |
| `npm test` | Unitarias (sin BD) |
| `npm run test:e2e` | e2e contra PostgreSQL real |
| `npm run test:cov` | Unitarias + e2e con umbral de **70 % de ramas** (falla si no se cumple) |

Las e2e usan `TEST_DATABASE_URL` si existe (CI); si no, levantan un PostgreSQL embebido temporal.

| Comando (en `frontend/`) | Qué hace |
| --- | --- |
| `npm run lint` | ESLint (angular-eslint) |
| `npm run test:ci` | Unitarias (Vitest) |
| `npm run build` | Build de producción en `frontend/dist/frontend/browser` |

## Contrato para CI y despliegue

### Backend

- Puerto `PORT` (3000 por defecto). Arranque: `node dist/main.js` tras `npm ci && npm run build`.
- Las migraciones se ejecutan solas al arrancar (`migrationsRun`). Deben ser **compatibles hacia atrás**
  para permitir el rollback a la versión anterior.
- `GET /health` → 200 `{status:"ok",db:"up"}` o 503 si la BD no responde (HEALTHCHECK y smoke test).
- `GET /version` → `{version, commit}` tomados de `APP_VERSION` y `GIT_COMMIT` (inyectar en la imagen).
- `GET /metrics` → formato Prometheus.
- Logs JSON en stdout (pino); el header `Authorization` y las contraseñas se ocultan.

Variables de entorno (ver `backend/.env.example`):

| Variable | Obligatoria | Notas |
| --- | --- | --- |
| `DATABASE_URL` | sí | `postgres://…` |
| `DATABASE_SSL` | no | `true` en Neon/RDS |
| `JWT_SECRET` | sí | ≥ 32 caracteres. **Secreto**: solo en la plataforma / GitHub Secrets |
| `APP_VERSION`, `GIT_COMMIT` | no | Las fija el pipeline |
| `SEED_ON_BOOT` | no | `true` para garantizar los datos semilla |
| `SEED_ADMIN_PASSWORD`, `SEED_RECEPTION_PASSWORD`, `SEED_GUEST_PASSWORD` | no | **Secretos** |
| `CORS_ORIGIN` | no | URL(s) del frontend separadas por coma |

### Frontend

Sitio estático. La configuración de ejecución se lee de `build-info.json` en la raíz del sitio; el
pipeline debe **sobrescribirlo** en `dist/frontend/browser/build-info.json` al publicar:

```json
{ "version": "1.0.0", "commit": "<sha>", "apiUrl": "https://api.ejemplo.com" }
```

Como es una SPA, el hosting debe redirigir las rutas desconocidas a `index.html`.

## Cómo se entrega una versión

1. Cada cambio va en una rama y entra a `main` por PR, con la aprobación de otro integrante.
2. Al fusionar, el workflow CD construye la imagen de la API, la publica en GHCR y la despliega en EC2.
3. El frontend se publica en S3 y se invalida CloudFront.
4. Una prueba final verifica que la API y la página respondan.
5. Si algo sale mal, se ejecuta el workflow Rollback con la etiqueta de una versión anterior.

Infraestructura: EC2 (API con Docker y Caddy), RDS PostgreSQL, S3 y CloudFront (frontend), CloudWatch (logs).

## Uso de IA

Se usó Claude Code (Anthropic) como asistente para generar y revisar el código. Cada integrante
revisó y debe poder explicar cualquier archivo del repositorio.
