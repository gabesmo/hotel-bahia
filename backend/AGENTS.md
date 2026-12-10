# AGENTS.md

Backend NestJS 12 (ESM) del Sistema de Gestión Hotelera — Hotel Bahía.

- ESM: los imports relativos terminan en `.js`; no existe `__dirname` (usar `import.meta.dirname`).
- Pruebas con Vitest (`vi.fn()`, no `jest.fn()`): unitarias `*.spec.ts` junto al código, e2e en `test/*.e2e-spec.ts`.
- Lint con ESLint (`npm run lint`). Cobertura de ramas mínima 70 % (`npm run test:cov`).
- Persistencia: TypeORM + PostgreSQL. Cambios de esquema solo con migraciones (`src/database/migrations`), siempre compatibles hacia atrás.
- Documentación de Nest: https://docs.nestjs.com/llms.txt
