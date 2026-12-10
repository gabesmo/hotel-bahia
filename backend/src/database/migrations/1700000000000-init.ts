import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Esquema inicial (usuarios, tipos de habitación y habitaciones).
 * Las migraciones futuras deben ser compatibles hacia atrás: añadir columnas
 * nulas o con valor por defecto, nunca renombrar/eliminar en el mismo release.
 */
export class Init1700000000000 implements MigrationInterface {
  name = 'Init1700000000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    await q.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(255) NOT NULL UNIQUE,
        password_hash varchar(100) NOT NULL,
        name varchar(120) NOT NULL,
        role varchar(20) NOT NULL DEFAULT 'GUEST'
          CHECK (role IN ('GUEST','RECEPTIONIST','ADMIN')),
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`
      CREATE TABLE room_types (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(80) NOT NULL UNIQUE,
        description text NOT NULL DEFAULT '',
        capacity int NOT NULL CHECK (capacity > 0),
        price_per_night int NOT NULL CHECK (price_per_night >= 0),
        amenities jsonb NOT NULL DEFAULT '[]'::jsonb,
        images jsonb NOT NULL DEFAULT '[]'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`
      CREATE TABLE rooms (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        number varchar(10) NOT NULL UNIQUE,
        floor int NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'AVAILABLE'
          CHECK (status IN ('AVAILABLE','OCCUPIED','CLEANING','MAINTENANCE')),
        type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`CREATE INDEX idx_rooms_type_id ON rooms(type_id)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE rooms`);
    await q.query(`DROP TABLE room_types`);
    await q.query(`DROP TABLE users`);
  }
}
