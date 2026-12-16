import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ReservationStatus, Role, RoomStatus } from '../src/common/enums.js';
import { addDays, hotelToday, nightRate } from '../src/common/stay.js';
import { createApp, resetData, tokenFor } from './helpers.js';

// Fechas relativas a hoy para que las pruebas no caduquen. El año siguiente cae dentro del
// máximo de anticipación (730 días); marzo nunca es temporada alta.
const today = hotelToday();
const nextYear = Number(today.slice(0, 4)) + 1;
const march = (day: number) => `${nextYear}-03-${String(day).padStart(2, '0')}`;

describe('Reservas y disponibilidad (e2e)', () => {
  let app: INestApplication;
  let admin: string;
  let reception: string;
  let guest: string;
  let otherGuest: string;
  let doubleId: string;
  let suiteId: string;
  const rooms: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const book = (token: string, body: Record<string, unknown>) => http().post('/reservations').set(auth(token)).send(body);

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
    otherGuest = await tokenFor(app, Role.GUEST, 'otro');

    const type = async (name: string, capacity: number, pricePerNight: number) =>
      (await http().post('/room-types').set(auth(admin)).send({ name, capacity, pricePerNight }).expect(201)).body.id as string;
    doubleId = await type('Doble', 2, 100_000);
    suiteId = await type('Suite', 4, 300_000);
    for (const [number, typeId] of [['101', doubleId], ['102', doubleId], ['301', suiteId]] as const) {
      rooms[number] = (await http().post('/rooms').set(auth(admin)).send({ number, floor: 1, typeId }).expect(201)).body.id;
    }
  });

  describe('RF-02 disponibilidad', () => {
    it('es pública: cuenta habitaciones libres por tipo y cotiza la estadía', async () => {
      const res = await http().get(`/availability?checkIn=${march(1)}&checkOut=${march(4)}`).expect(200);
      const byName = Object.fromEntries(res.body.types.map((t: any) => [t.name, t]));
      expect(byName.Doble.availableRooms).toBe(2);
      expect(byName.Doble.quote).toMatchObject({ nights: 3, baseAmount: 300_000, surchargeAmount: 0, totalAmount: 300_000 });
      expect(byName.Suite.availableRooms).toBe(1);

      const forFour = await http().get(`/availability?checkIn=${march(1)}&checkOut=${march(4)}&guests=4`).expect(200);
      expect(forFour.body.types.map((t: any) => t.name)).toEqual(['Suite']);
    });

    it('aplica el recargo de temporada alta a las noches que caen en ella', async () => {
      const res = await http().get(`/availability?checkIn=${nextYear}-06-13&checkOut=${nextYear}-06-17`).expect(200);
      const doble = res.body.types.find((t: any) => t.name === 'Doble');
      expect(doble.quote).toEqual({ nights: 4, highSeasonNights: 2, baseAmount: 400_000, surchargeAmount: 40_000, totalAmount: 440_000 });
    });

    it('valida el rango de fechas', async () => {
      await http().get(`/availability?checkIn=${march(4)}&checkOut=${march(1)}`).expect(400);
      await http().get(`/availability?checkIn=${addDays(today, -1)}&checkOut=${today}`).expect(400);
      await http().get(`/availability?checkIn=${nextYear}-02-30&checkOut=${nextYear}-03-02`).expect(400);
      await http().get(`/availability?checkIn=manana&checkOut=${march(2)}`).expect(400);
      await http().get(`/availability?checkIn=${march(1)}`).expect(400);
    });

    it('lista habitaciones libres para recepción, sin las de mantenimiento ni las ocupadas', async () => {
      await book(guest, { roomId: rooms['101'], checkIn: march(1), checkOut: march(3), guests: 2 }).expect(201);
      await http().patch(`/rooms/${rooms['301']}/status`).set(auth(reception)).send({ status: RoomStatus.MAINTENANCE }).expect(200);

      const free = async (qs: string) =>
        (await http().get(`/availability/rooms?${qs}`).set(auth(reception)).expect(200)).body.map((r: any) => r.number);
      expect(await free(`checkIn=${march(2)}&checkOut=${march(5)}`)).toEqual(['102']);
      // Salida y llegada el mismo día no se solapan.
      expect(await free(`checkIn=${march(3)}&checkOut=${march(5)}`)).toEqual(['101', '102']);
      expect(await free(`checkIn=${march(3)}&checkOut=${march(5)}&roomTypeId=${suiteId}`)).toEqual([]);
      await http().get(`/availability/rooms?checkIn=${march(3)}&checkOut=${march(5)}`).set(auth(guest)).expect(403);
    });

    it('calendario mensual: habitaciones y reservas del mes (sin las canceladas)', async () => {
      const a = (await book(guest, { roomId: rooms['101'], checkIn: `${nextYear}-02-27`, checkOut: march(2), guests: 1 }).expect(201)).body;
      const b = (await book(guest, { roomId: rooms['102'], checkIn: march(10), checkOut: march(12), guests: 1 }).expect(201)).body;
      await book(guest, { roomId: rooms['301'], checkIn: `${nextYear}-04-01`, checkOut: `${nextYear}-04-03`, guests: 1 }).expect(201);
      await http().post(`/reservations/${b.id}/cancel`).set(auth(guest)).expect(200);

      const res = await http().get(`/availability/calendar?month=${nextYear}-03`).set(auth(reception)).expect(200);
      expect(res.body).toMatchObject({ from: march(1), to: march(31) });
      expect(res.body.rooms.map((r: any) => r.number)).toEqual(['101', '102', '301']);
      expect(res.body.reservations).toEqual([
        { id: a.id, code: a.code, status: 'PENDING', roomId: rooms['101'], checkIn: `${nextYear}-02-27`, checkOut: march(2), guestName: 'Usuario GUEST' },
      ]);

      const dec = await http().get(`/availability/calendar?month=${nextYear}-12`).set(auth(admin)).expect(200);
      expect(dec.body.to).toBe(`${nextYear}-12-31`);
      await http().get('/availability/calendar?month=2027-13').set(auth(admin)).expect(400);
      await http().get('/availability/calendar?month=1999-01').set(auth(admin)).expect(400);
      await http().get(`/availability/calendar?month=${nextYear}-03`).set(auth(guest)).expect(403);
    });
  });

  describe('RF-01 catálogo filtrado por fechas', () => {
    it('oculta los tipos sin habitaciones libres en esas fechas', async () => {
      await book(guest, { roomTypeId: suiteId, checkIn: march(1), checkOut: march(5), guests: 3 }).expect(201);
      const names = async (qs: string) => (await http().get(`/room-types?${qs}`).expect(200)).body.map((t: any) => t.name);
      expect(await names(`checkIn=${march(2)}&checkOut=${march(3)}`)).toEqual(['Doble']);
      expect(await names(`checkIn=${march(5)}&checkOut=${march(6)}`)).toEqual(['Doble', 'Suite']);
      await http().get(`/room-types?checkIn=${march(2)}`).expect(400);
      await http().get(`/room-types?checkIn=${march(3)}&checkOut=${march(2)}`).expect(400);
    });
  });

  describe('RF-03 reservas', () => {
    it('reservar un tipo asigna una habitación libre, calcula el total y da un código único', async () => {
      const res = await book(guest, { roomTypeId: doubleId, checkIn: march(1), checkOut: march(4), guests: 2 }).expect(201);
      expect(res.body).toMatchObject({
        status: ReservationStatus.PENDING,
        nights: 3,
        pricePerNight: 100_000,
        totalAmount: 300_000,
        cancellationFee: 0,
        room: { number: '101', type: { name: 'Doble' } },
      });
      expect(res.body.code).toMatch(/^HB-[A-HJ-NP-Z2-9]{6}$/);
      expect(res.body.freeCancellationUntil).toEqual(expect.any(String));
      expect(res.body).not.toHaveProperty('guest');

      const second = await book(guest, { roomTypeId: doubleId, checkIn: march(2), checkOut: march(3), guests: 1 }).expect(201);
      expect(second.body.room.number).toBe('102');
      expect(second.body.code).not.toBe(res.body.code);

      // 101 ocupada del 1 al 4 y 102 del 2 al 3: no queda ninguna Doble libre del 2 al 4.
      const full = await book(otherGuest, { roomTypeId: doubleId, checkIn: march(2), checkOut: march(4), guests: 1 }).expect(409);
      expect(full.body.message).toContain('No hay habitaciones Doble disponibles');
    });

    it('valida capacidad, fechas, solapamiento y mantenimiento', async () => {
      const base = { roomTypeId: doubleId, checkIn: march(1), checkOut: march(2) };
      expect((await book(guest, { ...base, guests: 3 }).expect(400)).body.message).toContain('hasta 2 huéspedes');
      await book(guest, { ...base, guests: 1, checkIn: march(2) }).expect(400);
      await book(guest, { ...base, guests: 1, checkIn: addDays(today, -2), checkOut: today }).expect(400);
      await book(guest, { checkIn: march(1), checkOut: march(2), guests: 1 }).expect(400);
      await book(guest, { ...base, roomId: rooms['101'], guests: 1 }).expect(400);
      await book(guest, { roomTypeId: '00000000-0000-4000-8000-000000000000', checkIn: march(1), checkOut: march(2), guests: 1 }).expect(404);
      await book(guest, { roomId: '00000000-0000-4000-8000-000000000000', checkIn: march(1), checkOut: march(2), guests: 1 }).expect(404);

      await book(guest, { roomId: rooms['101'], checkIn: march(1), checkOut: march(5), guests: 1 }).expect(201);
      const overlap = await book(otherGuest, { roomId: rooms['101'], checkIn: march(4), checkOut: march(6), guests: 1 }).expect(409);
      expect(overlap.body.message).toBe('La habitación ya está reservada en esas fechas');
      await book(otherGuest, { roomId: rooms['101'], checkIn: march(5), checkOut: march(6), guests: 1 }).expect(201);

      await http().patch(`/rooms/${rooms['301']}/status`).set(auth(admin)).send({ status: RoomStatus.MAINTENANCE }).expect(200);
      const maintenance = await book(guest, { roomId: rooms['301'], checkIn: march(10), checkOut: march(11), guests: 1 }).expect(409);
      expect(maintenance.body.message).toContain('mantenimiento');
      await book(guest, { roomTypeId: suiteId, checkIn: march(10), checkOut: march(11), guests: 1 }).expect(409);
      await http().post('/reservations').send({ roomTypeId: doubleId, checkIn: march(20), checkOut: march(21), guests: 1 }).expect(401);
    });

    it('el huésped ve solo sus reservas; recepción ve todas con el nombre del huésped', async () => {
      const mine = (await book(guest, { roomId: rooms['101'], checkIn: march(1), checkOut: march(2), guests: 1 }).expect(201)).body;
      const theirs = (await book(otherGuest, { roomId: rooms['102'], checkIn: march(1), checkOut: march(2), guests: 1 }).expect(201)).body;

      const list = await http().get('/reservations/mine').set(auth(guest)).expect(200);
      expect(list.body.map((r: any) => r.code)).toEqual([mine.code]);
      await http().get(`/reservations/${mine.id}`).set(auth(guest)).expect(200);
      await http().get(`/reservations/${theirs.id}`).set(auth(guest)).expect(404);
      await http().post(`/reservations/${theirs.id}/cancel`).set(auth(guest)).expect(404);
      await http().get('/reservations').set(auth(guest)).expect(403);

      const all = await http().get('/reservations').set(auth(reception)).expect(200);
      expect(all.body).toHaveLength(2);
      expect(all.body[0].guest).toEqual({ id: expect.any(String), name: 'Usuario GUEST', email: 'guest@test.local' });
      expect(JSON.stringify(all.body)).not.toContain('passwordHash');

      const filtered = async (qs: string) => (await http().get(`/reservations?${qs}`).set(auth(admin)).expect(200)).body.length;
      expect(await filtered(`code=${mine.code.toLowerCase()}`)).toBe(1);
      expect(await filtered('status=CONFIRMED')).toBe(0);
      expect(await filtered(`from=${march(2)}`)).toBe(0);
      expect(await filtered(`from=${march(1)}&to=${march(2)}`)).toBe(2);
      expect(await filtered(`to=${march(1)}`)).toBe(0);
      await http().get('/reservations?status=ROTA').set(auth(admin)).expect(400);
      await http().get(`/reservations/${mine.id}`).set(auth(admin)).expect(200);
    });

    it('cancelar con más de 48 h es gratis y libera la habitación', async () => {
      const r = (await book(guest, { roomId: rooms['301'], checkIn: march(1), checkOut: march(3), guests: 2 }).expect(201)).body;
      const cancelled = await http().post(`/reservations/${r.id}/cancel`).set(auth(guest)).expect(200);
      expect(cancelled.body).toMatchObject({ status: ReservationStatus.CANCELLED, cancellationFee: 0 });
      expect(cancelled.body.cancelledAt).toEqual(expect.any(String));
      await http().post(`/reservations/${r.id}/cancel`).set(auth(guest)).expect(409);
      await book(otherGuest, { roomId: rooms['301'], checkIn: march(1), checkOut: march(3), guests: 2 }).expect(201);
    });

    it('cancelar a menos de 48 h de la llegada cobra la primera noche', async () => {
      const checkIn = addDays(today, 1);
      const r = (await book(guest, { roomId: rooms['101'], checkIn, checkOut: addDays(today, 3), guests: 1 }).expect(201)).body;
      const cancelled = await http().post(`/reservations/${r.id}/cancel`).set(auth(reception)).expect(200);
      expect(cancelled.body.cancellationFee).toBe(nightRate(100_000, checkIn));
    });

    it('recepción avanza los estados en orden: Pendiente → Confirmada → En curso → Finalizada', async () => {
      const r = (await book(guest, { roomId: rooms['101'], checkIn: today, checkOut: addDays(today, 2), guests: 1 }).expect(201)).body;
      const status = (token: string, s: string) => http().patch(`/reservations/${r.id}/status`).set(auth(token)).send({ status: s });

      await status(guest, 'CONFIRMED').expect(403);
      await status(reception, 'CHECKED_IN').expect(409);
      await status(reception, 'CANCELLED').expect(400);
      expect((await status(reception, 'CONFIRMED').expect(200)).body.status).toBe('CONFIRMED');
      expect((await status(reception, 'CHECKED_IN').expect(200)).body.status).toBe('CHECKED_IN');
      await http().post(`/reservations/${r.id}/cancel`).set(auth(reception)).expect(409);
      expect((await status(admin, 'COMPLETED').expect(200)).body.status).toBe('COMPLETED');
      await status(admin, 'COMPLETED').expect(409);
    });

    it('no se hace check-in antes de la fecha de llegada', async () => {
      const r = (await book(guest, { roomId: rooms['101'], checkIn: march(1), checkOut: march(2), guests: 1 }).expect(201)).body;
      await http().patch(`/reservations/${r.id}/status`).set(auth(reception)).send({ status: 'CONFIRMED' }).expect(200);
      const res = await http().patch(`/reservations/${r.id}/status`).set(auth(reception)).send({ status: 'CHECKED_IN' }).expect(409);
      expect(res.body.message).toContain('fecha de llegada');
    });

    it('una habitación con reservas no se puede eliminar', async () => {
      await book(guest, { roomId: rooms['102'], checkIn: march(1), checkOut: march(2), guests: 1 }).expect(201);
      await http().delete(`/rooms/${rooms['102']}`).set(auth(admin)).expect(409);
    });
  });
});
