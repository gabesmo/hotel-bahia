# Hotel Bahía — Sistema de Gestión Hotelera

Proyecto final de Desarrollo de Software II (Univalle, sede Tuluá). Aplicación web para ver
habitaciones, consultar disponibilidad, reservar, administrar el inventario y operar la recepción,
entregada con integración y despliegue continuos.

- **URL pública:** _pendiente (despliegue)_
- **Monitor de disponibilidad:** _pendiente_

| Integrante | Responsabilidad |
| --- | --- |
| Gabriel Esteban Burbano Mora | Backend (NestJS) y frontend (Angular) |
| Miguel | Despliegue en AWS |
| Rigoberto | Pipelines (CI, releases, CD) |

## Estructura

```
backend/    API NestJS 12 (ESM) + TypeORM + PostgreSQL
frontend/   Angular 22 (standalone, signals, sin zone.js)
```

## Estado por entrega

| Entrega | Requisito | Estado |
| --- | --- | --- |
| 1 | RF-01 catálogo con filtros (huéspedes, tipo, precio) | ✅ (el filtro por fechas llega con RF-02) |
| 1 | RF-04 CRUD de tipos y habitaciones con estado operativo | ✅ |
| 1 | Pruebas unitarias + e2e, ESLint, cobertura de ramas ≥ 70 % | ✅ backend 84 % ramas |
| 2 | RF-08 login JWT por rol, migraciones y semilla (3 tipos, 15 habitaciones) | ✅ adelantado |
| — | `/health`, `/version`, `/metrics`, logs JSON, versión y commit en el frontend | ✅ |
| 2–3 | RF-02, RF-03, RF-05, RF-06, RF-07, RF-09 | Pendiente |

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

## Uso de IA

Se usó Claude Code (Anthropic) como asistente para generar y revisar el código. Cada integrante
revisó y debe poder explicar cualquier archivo del repositorio.
