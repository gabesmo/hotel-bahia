import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '../src/common/enums.js';
import { createApp, resetData, tokenFor } from './helpers.js';

/** Año fijo para que los meses y los totales del reporte sean exactos. */
const Y = 2031;

describe('Panel administrativo: RF-07 (e2e)', () => {
  let app: INestApplication;
  let admin: string;
  let reception: string;
  let guest: string;
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    app = await createApp();
  });
  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetData(app);
    admin = await tokenFor(app, Role.ADMIN);
    reception = await tokenFor(app, Role.RECEPTIONIST);
    guest = await tokenFor(app, Role.GUEST);

    const db = app.get(DataSource);
    const [type] = await db.query(`INSERT INTO room_types (name, capacity, price_per_night) VALUES ('Doble', 2, 100000) RETURNING id`);
    const rooms: Record<string, string> = {};
    for (const number of ['101', '102', '103', '104']) {
      const [room] = await db.query(`INSERT INTO rooms (number, floor, type_id) VALUES ($1, 1, $2) RETURNING id`, [number, type.id]);
      rooms[number] = room.id;
    }
    const [user] = await db.query(`SELECT id FROM users WHERE role = 'GUEST'`);

    const reservation = async (code: string, status: string, room: string, checkIn: string, checkOut: string, total: number, extra: { fee?: number; cancelledAt?: string } = {}) => {
      const [row] = await db.query(
        `INSERT INTO reservations (code, status, check_in, check_out, nights, guests, price_per_night, base_amount,
                                   surcharge_amount, total_amount, cancellation_fee, room_id, guest_id, cancelled_at)
         VALUES ($1, $2, $3, $4, 1, 1, $5, $5, 0, $5, $6, $7, $8, $9) RETURNING id`,
        [code, status, checkIn, checkOut, total, extra.fee ?? 0, rooms[room], user.id, extra.cancelledAt ?? null],
      );
      return row.id as string;
    };
    const charge = (reservationId: string, amount: number, createdAt: string) =>
      db.query(
        `INSERT INTO reservation_charges (reservation_id, description, quantity, unit_price, amount, created_at)
         VALUES ($1, 'Minibar', 1, $2, $2, $3)`,
        [reservationId, amount, createdAt],
      );

    const a = await reservation('HB-AAAAAA', 'COMPLETED', '101', `${Y}-03-01`, `${Y}-03-04`, 300_000);
    await reservation('HB-BBBBBB', 'CONFIRMED', '102', `${Y}-03-03`, `${Y}-03-05`, 200_000);
    await reservation('HB-CCCCCC', 'PENDING', '103', `${Y}-03-03`, `${Y}-03-04`, 100_000);
    // Cancelada el 31 de marzo a las 22:00 en Colombia (1 de abril en UTC): la penalidad es de marzo.
    await reservation('HB-DDDDDD', 'CANCELLED', '104', `${Y}-03-10`, `${Y}-03-12`, 200_000, { fee: 100_000, cancelledAt: `${Y}-04-01T03:00:00Z` });
    const e = await reservation('HB-EEEEEE', 'CHECKED_IN', '101', `${Y}-04-28`, `${Y}-05-02`, 400_000);
    // 1 de marzo a las 23:00 en Colombia (2 de marzo en UTC) y 30 de abril a las 21:00 (1 de mayo en UTC).
    await charge(a, 24_000, `${Y}-03-02T04:00:00Z`);
    await charge(e, 6_000, `${Y}-05-01T02:00:00Z`);
  });

  it('ocupación diaria del mes: confirmadas, en curso y finalizadas sobre el total de habitaciones', async () => {
    const res = await http().get(`/reports/occupancy?month=${Y}-03`).set(auth(admin)).expect(200);
    expect(res.body.rooms).toBe(4);
    expect(res.body.days).toHaveLength(31);
    expect(res.body.days.slice(0, 5)).toEqual([
      { date: `${Y}-03-01`, occupied: 1, rooms: 4, rate: 25 },
      { date: `${Y}-03-02`, occupied: 1, rooms: 4, rate: 25 },
      { date: `${Y}-03-03`, occupied: 2, rooms: 4, rate: 50 }, // la pendiente no cuenta
      { date: `${Y}-03-04`, occupied: 1, rooms: 4, rate: 25 }, // el día de salida queda libre
      { date: `${Y}-03-05`, occupied: 0, rooms: 4, rate: 0 },
    ]);
    // La cancelada (10 y 11 de marzo) tampoco cuenta.
    expect(res.body.days[9].occupied).toBe(0);
    expect(res.body.averageRate).toBe(Math.round(((25 + 25 + 50 + 25) / 31) * 10) / 10);

    const may = await http().get(`/reports/occupancy?month=${Y}-05`).set(auth(admin)).expect(200);
    expect(may.body.days.map((d: { occupied: number }) => d.occupied).slice(0, 3)).toEqual([1, 0, 0]);
    const feb = await http().get(`/reports/occupancy?month=${Y}-02`).set(auth(admin)).expect(200);
    expect(feb.body.days).toHaveLength(28);
  });

  it('ingresos por mes: hospedaje, penalidades y consumos en hora de Colombia', async () => {
    const res = await http().get(`/reports/revenue?year=${Y}`).set(auth(admin)).expect(200);
    expect(res.body.months).toHaveLength(12);
    expect(res.body.months[2]).toEqual({ month: `${Y}-03`, lodging: 500_000, cancellationFees: 100_000, charges: 24_000, total: 624_000 });
    expect(res.body.months[3]).toEqual({ month: `${Y}-04`, lodging: 400_000, cancellationFees: 0, charges: 6_000, total: 406_000 });
    expect(res.body.months[4].total).toBe(0);
    expect(res.body.total).toBe(1_030_000);

    const empty = await http().get(`/reports/revenue?year=${Y + 1}`).set(auth(admin)).expect(200);
    expect(empty.body.total).toBe(0);
  });

  it('reservas por estado de las que llegan en el mes, con todos los estados', async () => {
    const res = await http().get(`/reports/reservations-by-status?month=${Y}-03`).set(auth(admin)).expect(200);
    expect(res.body).toEqual({
      month: `${Y}-03`,
      total: 4,
      byStatus: [
        { status: 'PENDING', count: 1 },
        { status: 'CONFIRMED', count: 1 },
        { status: 'CHECKED_IN', count: 0 },
        { status: 'COMPLETED', count: 1 },
        { status: 'CANCELLED', count: 1 },
      ],
    });
  });

  it('un hotel sin habitaciones tiene 0 % de ocupación (sin dividir por cero)', async () => {
    await app.get(DataSource).query('TRUNCATE reservation_charges, reservations, rooms CASCADE');
    const res = await http().get(`/reports/occupancy?month=${Y}-03`).set(auth(admin)).expect(200);
    expect(res.body).toMatchObject({ rooms: 0, averageRate: 0 });
    expect(res.body.days[0]).toEqual({ date: `${Y}-03-01`, occupied: 0, rooms: 0, rate: 0 });
  });

  it('solo el administrador ve el panel y los parámetros se validan', async () => {
    await http().get(`/reports/occupancy?month=${Y}-03`).set(auth(reception)).expect(403);
    await http().get(`/reports/revenue?year=${Y}`).set(auth(guest)).expect(403);
    await http().get(`/reports/reservations-by-status?month=${Y}-03`).expect(401);
    await http().get(`/reports/occupancy?month=${Y}-13`).set(auth(admin)).expect(400);
    await http().get('/reports/reservations-by-status').set(auth(admin)).expect(400);
    await http().get('/reports/revenue?year=dos-mil').set(auth(admin)).expect(400);
    await http().get('/reports/revenue?year=1999').set(auth(admin)).expect(400);
  });
});
