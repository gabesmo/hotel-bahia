import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RF-02 / RF-03 / RF-09: tabla de reservas.
 *
 * Solo añade una tabla, así que es compatible hacia atrás: la versión anterior de la API sigue
 * funcionando sobre este esquema (rollback sin revertir la migración).
 *
 * La restricción de exclusión impide, en la propia base de datos, que una habitación tenga dos
 * reservas activas con noches en común. Así, aunque lleguen dos peticiones al mismo tiempo,
 * solo una puede quedar guardada (RF-09).
 */
export class Reservations1700000000001 implements MigrationInterface {
  name = 'Reservations1700000000001';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);
    await q.query(`
      CREATE TABLE reservations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code varchar(12) NOT NULL UNIQUE,
        status varchar(20) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING','CONFIRMED','CHECKED_IN','COMPLETED','CANCELLED')),
        check_in date NOT NULL,
        check_out date NOT NULL,
        guests int NOT NULL CHECK (guests > 0),
        nights int NOT NULL CHECK (nights > 0),
        price_per_night int NOT NULL CHECK (price_per_night >= 0),
        base_amount int NOT NULL CHECK (base_amount >= 0),
        surcharge_amount int NOT NULL CHECK (surcharge_amount >= 0),
        total_amount int NOT NULL CHECK (total_amount >= 0),
        cancellation_fee int NOT NULL DEFAULT 0 CHECK (cancellation_fee >= 0),
        room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
        guest_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        cancelled_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT reservations_dates_check CHECK (check_out > check_in),
        CONSTRAINT reservations_no_overlap EXCLUDE USING gist (
          room_id WITH =,
          daterange(check_in, check_out, '[)') WITH &&
        ) WHERE (status IN ('PENDING','CONFIRMED','CHECKED_IN'))
      )`);
    await q.query(`CREATE INDEX idx_reservations_guest_id ON reservations(guest_id)`);
    await q.query(`CREATE INDEX idx_reservations_status ON reservations(status)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE reservations`);
  }
}
