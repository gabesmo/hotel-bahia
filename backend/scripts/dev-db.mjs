// PostgreSQL local sin Docker (para quien no tenga Docker instalado).
// Uso: npm run db:dev  → postgres://hotel:hotel@localhost:5432/hotel  (Ctrl+C para detener)
// Con Docker, preferir `docker compose up db` desde la raíz del repositorio.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const databaseDir = join(import.meta.dirname, '..', '.pgdata');
const firstRun = !existsSync(databaseDir);
const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'hotel',
  password: 'hotel',
  port: Number(process.env.PGPORT ?? 5432),
  persistent: true,
  onLog: () => {},
});

if (firstRun) await pg.initialise();
await pg.start();
if (firstRun) await pg.createDatabase('hotel');
console.log(`PostgreSQL listo en postgres://hotel:hotel@localhost:${process.env.PGPORT ?? 5432}/hotel`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
