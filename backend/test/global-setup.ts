import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

/**
 * Base de datos para las pruebas e2e y de concurrencia.
 * - Si existe TEST_DATABASE_URL (CI con servicio postgres) se usa tal cual.
 * - Si no, se levanta un PostgreSQL embebido temporal (no requiere Docker).
 */
export default async function setup(project: TestProject) {
  if (process.env.TEST_DATABASE_URL) {
    project.provide('databaseUrl', process.env.TEST_DATABASE_URL);
    return;
  }
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dir = mkdtempSync(join(tmpdir(), 'hotel-pg-'));
  const port = 54000 + Math.floor(Math.random() * 1000);
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'postgres',
    password: 'test',
    port,
    persistent: false,
    // Las violaciones de restricciones que las pruebas provocan a propósito ensucian la salida.
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('hotel_test');
  project.provide('databaseUrl', `postgres://postgres:test@localhost:${port}/hotel_test`);

  return async () => {
    await pg.stop();
    rmSync(dir, { recursive: true, force: true });
  };
}

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
