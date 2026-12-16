import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role } from '../src/common/enums.js';
import { hotelToday } from '../src/common/stay.js';
import { createApp, resetData, tokenFor } from './helpers.js';

const year = Number(hotelToday().slice(0, 4)) + 1;
const stay = { checkIn: `${year}-03-10`, checkOut: `${year}-03-13` };
const ATTEMPTS = 10;

/**
 * RF-09: dos (o más) reservas simultáneas de la misma habitación y fechas: solo una se confirma.
 * Las peticiones salen a la vez contra PostgreSQL real; la restricción de exclusión de la tabla
 * `reservations` es la que garantiza el resultado, no una consulta previa en la aplicación.
 */
describe('RF-09 concurrencia de reservas (e2e)', () => {
  let app: INestApplication;
  let guests: string[];
  let typeId: string;
  let roomIds: string[];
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
    const admin = await tokenFor(app, Role.ADMIN);
    guests = await Promise.all(Array.from({ length: ATTEMPTS }, (_, i) => tokenFor(app, Role.GUEST, `huesped${i}`)));
    typeId = (await http().post('/room-types').set(auth(admin)).send({ name: 'Doble', capacity: 2, pricePerNight: 100_000 }).expect(201)).body.id;
    roomIds = [];
    for (const number of ['101', '102']) {
      roomIds.push((await http().post('/rooms').set(auth(admin)).send({ number, floor: 1, typeId }).expect(201)).body.id);
    }
  });

  const activeReservations = async (roomId?: string) => {
    const rows = await app.get(DataSource).query(
      `SELECT room_id FROM reservations WHERE status <> 'CANCELLED' ${roomId ? 'AND room_id = $1' : ''}`,
      roomId ? [roomId] : [],
    );
    return rows.length as number;
  };

  it(`${ATTEMPTS} reservas simultáneas de la misma habitación y fechas: solo una queda`, async () => {
    const results = await Promise.all(
      guests.map((token) => http().post('/reservations').set(auth(token)).send({ roomId: roomIds[0], ...stay, guests: 1 })),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(ATTEMPTS - 1);
    expect(await activeReservations(roomIds[0])).toBe(1);
  });

  it('reservas simultáneas por tipo: se ocupan las dos habitaciones y el resto recibe 409', async () => {
    const results = await Promise.all(
      guests.map((token) => http().post('/reservations').set(auth(token)).send({ roomTypeId: typeId, ...stay, guests: 1 })),
    );
    const created = results.filter((r) => r.status === 201);
    expect(created).toHaveLength(2);
    expect(new Set(created.map((r) => r.body.room.number))).toEqual(new Set(['101', '102']));
    expect(results.filter((r) => r.status === 409)).toHaveLength(ATTEMPTS - 2);
    expect(await activeReservations()).toBe(2);
  });

  it('una cancelación y una confirmación simultáneas no dejan un estado mezclado', async () => {
    const reception = await tokenFor(app, Role.RECEPTIONIST);
    const created = await http().post('/reservations').set(auth(guests[0])).send({ roomId: roomIds[1], ...stay, guests: 1 }).expect(201);
    const id = created.body.id;
    const [cancel, confirm] = await Promise.all([
      http().post(`/reservations/${id}/cancel`).set(auth(guests[0])),
      http().patch(`/reservations/${id}/status`).set(auth(reception)).send({ status: 'CONFIRMED' }),
    ]);
    // Una reserva confirmada también se puede cancelar, así que gane quien gane la cancelación
    // queda. Lo que no puede pasar es que la confirmación "reviva" una reserva ya cancelada.
    expect(cancel.status).toBe(200);
    expect([200, 409]).toContain(confirm.status);
    const final = (await http().get(`/reservations/${id}`).set(auth(reception)).expect(200)).body;
    expect(final.status).toBe('CANCELLED');
    expect(await activeReservations(roomIds[1])).toBe(0);
  });
});
