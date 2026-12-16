import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RF-05 / RF-06: dotación por habitación, cargos a la cuenta y cambios de habitación.
 *
 * Solo añade tablas nuevas: la versión anterior de la API sigue funcionando sobre este esquema,
 * así que un rollback de la imagen no necesita revertir la migración.
 */
export class StayOperations1700000000002 implements MigrationInterface {
  name = 'StayOperations1700000000002';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE supply_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(60) NOT NULL UNIQUE,
        kind varchar(20) NOT NULL CHECK (kind IN ('AMENITY','MINIBAR')),
        unit_price int NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
        low_stock_threshold int NOT NULL DEFAULT 0 CHECK (low_stock_threshold >= 0),
        default_quantity int NOT NULL DEFAULT 0 CHECK (default_quantity >= 0),
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    // Las existencias nunca bajan de cero: el CHECK es la última defensa si dos consumos compiten.
    await q.query(`
      CREATE TABLE room_supplies (
        room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        item_id uuid NOT NULL REFERENCES supply_items(id) ON DELETE CASCADE,
        quantity int NOT NULL CHECK (quantity >= 0),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (room_id, item_id)
      )`);
    await q.query(`
      CREATE TABLE reservation_charges (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        reservation_id uuid NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
        item_id uuid REFERENCES supply_items(id) ON DELETE SET NULL,
        description varchar(120) NOT NULL,
        quantity int NOT NULL CHECK (quantity > 0),
        unit_price int NOT NULL CHECK (unit_price >= 0),
        amount int NOT NULL CHECK (amount >= 0),
        created_by uuid REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`CREATE INDEX idx_reservation_charges_reservation ON reservation_charges(reservation_id)`);
    await q.query(`
      CREATE TABLE room_changes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        reservation_id uuid NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
        from_room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
        to_room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
        reason varchar(200),
        changed_by uuid REFERENCES users(id) ON DELETE SET NULL,
        changed_at timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`CREATE INDEX idx_room_changes_reservation ON room_changes(reservation_id)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE room_changes`);
    await q.query(`DROP TABLE reservation_charges`);
    await q.query(`DROP TABLE room_supplies`);
    await q.query(`DROP TABLE supply_items`);
  }
}
