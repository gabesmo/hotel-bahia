import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, RoomStatus } from '../src/common/enums.js';
import { addDays, hotelToday } from '../src/common/stay.js';
import { createApp, resetData, tokenFor } from './helpers.js';

const today = hotelToday();
const nextYear = Number(today.slice(0, 4)) + 1;
const march = (day: number) => `${nextYear}-03-${String(day).padStart(2, '0')}`;

/** Lee el cuerpo binario completo (PDF) en un Buffer. */
const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('Recepción y dotación: RF-05 y RF-06 (e2e)', () => {
  let app: INestApplication;
  let admin: string;
  let reception: string;
  let guest: string;
  let otherGuest: string;
  let doubleId: string;
  let suiteId: string;
  let towelsId: string;
  let waterId: string;
  const rooms: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const book = async (token: string, body: Record<string, unknown>) =>
    (await http().post('/reservations').set(auth(token)).send(body).expect(201)).body;
  const roomStatus = async (number: string) =>
    (await http().get(`/rooms/${rooms[number]}`).set(auth(reception)).expect(200)).body.status;
  const setRoomStatus = (number: string, status: RoomStatus) =>
    http().patch(`/rooms/${rooms[number]}/status`).set(auth(reception)).send({ status }).expect(200);
  const advance = (id: string, status: string) =>
    http().patch(`/reservations/${id}/status`).set(auth(reception)).send({ status });
  const stockOf = async (number: string, itemId: string) =>
    (await http().get(`/supplies/rooms/${rooms[number]}`).set(auth(reception)).expect(200)).body.find(
      (s: { itemId: string }) => s.itemId === itemId,
    );
  /** Reserva de hoy a pasado mañana, confirmada y con check-in hecho. */
  const checkedIn = async (number: string) => {
    const r = await book(guest, { roomId: rooms[number], checkIn: today, checkOut: addDays(today, 2), guests: 2 });
    await advance(r.id, 'CONFIRMED').expect(200);
    await advance(r.id, 'CHECKED_IN').expect(200);
    return r;
  };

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
    const item = async (body: Record<string, unknown>) =>
      (await http().post('/supplies/items').set(auth(admin)).send(body).expect(201)).body.id as string;
    towelsId = await item({ name: 'Toallas', kind: 'AMENITY', unitPrice: 0, lowStockThreshold: 2, defaultQuantity: 4 });
    waterId = await item({ name: 'Agua', kind: 'MINIBAR', unitPrice: 6_000, lowStockThreshold: 1, defaultQuantity: 3 });
  });

  describe('RF-05 dotación', () => {
    it('el administrador gestiona el catálogo; recepción solo lo consulta', async () => {
      const items = await http().get('/supplies/items').set(auth(reception)).expect(200);
      expect(items.body.map((i: { name: string }) => i.name)).toEqual(['Toallas', 'Agua']);

      const body = { name: 'Gaseosa', kind: 'MINIBAR', unitPrice: 7_000, lowStockThreshold: 1, defaultQuantity: 2 };
      await http().post('/supplies/items').set(auth(reception)).send(body).expect(403);
      await http().post('/supplies/items').set(auth(admin)).send({ ...body, name: 'Agua' }).expect(409);
      await http().post('/supplies/items').set(auth(admin)).send({ ...body, kind: 'OTRO' }).expect(400);

      const updated = await http().patch(`/supplies/items/${waterId}`).set(auth(admin)).send({ unitPrice: 6_500 }).expect(200);
      expect(updated.body.unitPrice).toBe(6_500);
      await http().patch(`/supplies/items/${waterId}`).set(auth(admin)).send({ name: 'Toallas' }).expect(409);
      await http().patch(`/supplies/items/${waterId}`).set(auth(admin)).send({}).expect(400);
      await http().patch('/supplies/items/00000000-0000-4000-8000-000000000000').set(auth(admin)).send({ unitPrice: 1 }).expect(404);
      await http().get('/supplies/items').set(auth(guest)).expect(403);
    });

    it('cada habitación arranca con la cantidad inicial; recepción repone y aparecen las alertas', async () => {
      expect(await stockOf('101', towelsId)).toMatchObject({ name: 'Toallas', quantity: 4, low: false });
      expect((await http().get('/supplies/low-stock').set(auth(reception)).expect(200)).body).toEqual([]);

      const after = await http().put(`/supplies/rooms/${rooms['101']}/items/${towelsId}`).set(auth(reception)).send({ quantity: 1 }).expect(200);
      expect(after.body.find((s: { itemId: string }) => s.itemId === towelsId)).toMatchObject({ quantity: 1, low: true });

      // Una habitación creada después del producto no tiene existencias: también alerta.
      const newRoom = (await http().post('/rooms').set(auth(admin)).send({ number: '103', floor: 1, typeId: doubleId }).expect(201)).body.id;
      const alerts = (await http().get('/supplies/low-stock').set(auth(reception)).expect(200)).body;
      expect(alerts.map((a: { roomNumber: string; itemName: string; quantity: number }) => [a.roomNumber, a.itemName, a.quantity])).toEqual([
        ['101', 'Toallas', 1],
        ['103', 'Agua', 0],
        ['103', 'Toallas', 0],
      ]);

      await http().put(`/supplies/rooms/${newRoom}/items/${towelsId}`).set(auth(reception)).send({ quantity: 4 }).expect(200);
      await http().put(`/supplies/rooms/${newRoom}/items/${towelsId}`).set(auth(reception)).send({ quantity: -1 }).expect(400);
      await http().put(`/supplies/rooms/00000000-0000-4000-8000-000000000000/items/${towelsId}`).set(auth(reception)).send({ quantity: 1 }).expect(404);
      await http().put(`/supplies/rooms/${newRoom}/items/00000000-0000-4000-8000-000000000000`).set(auth(reception)).send({ quantity: 1 }).expect(404);
      await http().get('/supplies/rooms/00000000-0000-4000-8000-000000000000').set(auth(reception)).expect(404);
      await http().get('/supplies/low-stock').set(auth(guest)).expect(403);
    });

    it('los consumos del minibar descuentan existencias y se cargan a la cuenta', async () => {
      const r = await checkedIn('101');
      const charge = (body: Record<string, unknown>, token = reception) => http().post(`/reservations/${r.id}/charges`).set(auth(token)).send(body);

      const account = await charge({ itemId: waterId, quantity: 2 }).expect(201);
      expect(account.body.lines.at(-1)).toEqual({ description: 'Minibar: Agua', quantity: 2, unitPrice: 6_000, amount: 12_000 });
      // Hoy puede ser temporada alta: el hospedaje es el total de la reserva, con o sin recargo.
      expect(account.body).toMatchObject({ lodgingAmount: r.totalAmount, chargesAmount: 12_000, total: r.totalAmount + 12_000 });
      expect(await stockOf('101', waterId)).toMatchObject({ quantity: 1, low: true });

      const short = await charge({ itemId: waterId, quantity: 2 }).expect(409);
      expect(short.body.message).toBe('No hay existencias suficientes de Agua en la habitación 101 (quedan 1)');
      expect(await stockOf('101', waterId)).toMatchObject({ quantity: 1 });

      await charge({ itemId: towelsId, quantity: 1 }).expect(400);
      await charge({ itemId: '00000000-0000-4000-8000-000000000000', quantity: 1 }).expect(404);
      await charge({ itemId: waterId, quantity: 0 }).expect(400);
      await charge({ itemId: waterId, quantity: 1 }, guest).expect(403);

      const pending = await book(guest, { roomId: rooms['102'], checkIn: march(1), checkOut: march(2), guests: 1 });
      const notInHouse = await http().post(`/reservations/${pending.id}/charges`).set(auth(reception)).send({ itemId: waterId, quantity: 1 }).expect(409);
      expect(notInHouse.body.message).toContain('estadía en curso');
    });

    it('consumos simultáneos nunca dejan existencias negativas ni cobran de más', async () => {
      const r = await checkedIn('101');
      await http().put(`/supplies/rooms/${rooms['101']}/items/${waterId}`).set(auth(reception)).send({ quantity: 5 }).expect(200);
      const results = await Promise.all(
        Array.from({ length: 10 }, () => http().post(`/reservations/${r.id}/charges`).set(auth(reception)).send({ itemId: waterId, quantity: 1 })),
      );
      expect(results.filter((x) => x.status === 201)).toHaveLength(5);
      expect(results.filter((x) => x.status === 409)).toHaveLength(5);
      expect(await stockOf('101', waterId)).toMatchObject({ quantity: 0 });
      const account = await http().get(`/reservations/${r.id}/account`).set(auth(reception)).expect(200);
      expect(account.body.chargesAmount).toBe(30_000);
    });
  });

  describe('RF-06 recepción', () => {
    it('check-in ocupa la habitación (solo si está disponible) y check-out la deja en limpieza', async () => {
      const r = await book(guest, { roomId: rooms['101'], checkIn: today, checkOut: addDays(today, 2), guests: 1 });
      await advance(r.id, 'CONFIRMED').expect(200);

      await setRoomStatus('101', RoomStatus.CLEANING);
      const blocked = await advance(r.id, 'CHECKED_IN').expect(409);
      expect(blocked.body.message).toBe('La habitación 101 está en limpieza; no se puede hacer el check-in');

      await setRoomStatus('101', RoomStatus.AVAILABLE);
      await advance(r.id, 'CHECKED_IN').expect(200);
      expect(await roomStatus('101')).toBe(RoomStatus.OCCUPIED);

      expect((await advance(r.id, 'COMPLETED').expect(200)).body.status).toBe('COMPLETED');
      expect(await roomStatus('101')).toBe(RoomStatus.CLEANING);
    });

    it('cambia de habitación una reserva futura y deja el historial en la cuenta', async () => {
      const r = await book(guest, { roomId: rooms['101'], checkIn: march(1), checkOut: march(4), guests: 2 });
      const move = (roomId: string, extra: Record<string, unknown> = {}, token = reception) =>
        http().post(`/reservations/${r.id}/room`).set(auth(token)).send({ roomId, ...extra });

      const moved = await move(rooms['102'], { reason: 'Pidió otra vista' }).expect(200);
      expect(moved.body.room.number).toBe('102');
      expect(moved.body.totalAmount).toBe(300_000); // se conserva el precio pactado
      // La reserva movida libera la habitación anterior.
      await book(otherGuest, { roomId: rooms['101'], checkIn: march(1), checkOut: march(4), guests: 1 });

      await move(rooms['102']).expect(400);
      await move('00000000-0000-4000-8000-000000000000').expect(404);
      const taken = await move(rooms['101']).expect(409);
      expect(taken.body.message).toBe('La habitación 101 ya está reservada en esas fechas');
      await setRoomStatus('301', RoomStatus.MAINTENANCE);
      expect((await move(rooms['301']).expect(409)).body.message).toContain('mantenimiento');
      await move(rooms['301'], {}, guest).expect(403);

      const account = await http().get(`/reservations/${r.id}/account`).set(auth(reception)).expect(200);
      expect(account.body.roomChanges).toEqual([
        { fromRoom: '101', toRoom: '102', reason: 'Pidió otra vista', changedAt: expect.any(String) },
      ]);
    });

    it('valida capacidad y estado al cambiar de habitación', async () => {
      const big = await book(guest, { roomId: rooms['301'], checkIn: march(10), checkOut: march(12), guests: 3 });
      const small = await http().post(`/reservations/${big.id}/room`).set(auth(reception)).send({ roomId: rooms['101'] }).expect(400);
      expect(small.body.message).toBe('La habitación 101 admite hasta 2 huéspedes');

      await http().post(`/reservations/${big.id}/cancel`).set(auth(guest)).expect(200);
      await http().post(`/reservations/${big.id}/room`).set(auth(reception)).send({ roomId: rooms['101'] }).expect(409);
      await http().post(`/reservations/${big.id}/room`).set(auth(reception)).send({ roomId: 'no-uuid' }).expect(400);
    });

    it('con el huésped alojado, la habitación nueva debe estar libre: pasa a ocupada y la anterior a limpieza', async () => {
      const r = await checkedIn('101');
      await setRoomStatus('102', RoomStatus.CLEANING);
      const dirty = await http().post(`/reservations/${r.id}/room`).set(auth(reception)).send({ roomId: rooms['102'] }).expect(409);
      expect(dirty.body.message).toBe('La habitación 102 está en limpieza');

      await setRoomStatus('102', RoomStatus.AVAILABLE);
      await http().post(`/reservations/${r.id}/room`).set(auth(reception)).send({ roomId: rooms['102'] }).expect(200);
      expect(await roomStatus('101')).toBe(RoomStatus.CLEANING);
      expect(await roomStatus('102')).toBe(RoomStatus.OCCUPIED);

      // Los consumos se descuentan ahora del minibar de la habitación nueva.
      await http().post(`/reservations/${r.id}/charges`).set(auth(reception)).send({ itemId: waterId, quantity: 1 }).expect(201);
      expect(await stockOf('102', waterId)).toMatchObject({ quantity: 2 });
      expect(await stockOf('101', waterId)).toMatchObject({ quantity: 3 });
    });

    it('la cuenta en PDF: el huésped descarga la suya, no la de otros', async () => {
      const r = await checkedIn('101');
      await http().post(`/reservations/${r.id}/charges`).set(auth(reception)).send({ itemId: waterId, quantity: 1 }).expect(201);

      const own = await http().get(`/reservations/${r.id}/account`).set(auth(guest)).expect(200);
      expect(own.body).toMatchObject({
        total: r.totalAmount + 6_000,
        reservation: { code: r.code, guest: { name: 'Usuario GUEST', email: 'guest@test.local' } },
      });
      expect(JSON.stringify(own.body)).not.toContain('passwordHash');

      const pdf = await http().get(`/reservations/${r.id}/account/pdf`).set(auth(guest)).buffer(true).parse(binary).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.headers['content-disposition']).toBe(`attachment; filename="cuenta-${r.code}.pdf"`);
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

      await http().get(`/reservations/${r.id}/account`).set(auth(otherGuest)).expect(404);
      await http().get(`/reservations/${r.id}/account/pdf`).set(auth(otherGuest)).expect(404);
      await http().get(`/reservations/${r.id}/account/pdf`).expect(401);
    });

    it('la cuenta de una reserva cancelada tarde solo tiene la penalidad', async () => {
      const r = await book(guest, { roomId: rooms['101'], checkIn: addDays(today, 1), checkOut: addDays(today, 3), guests: 1 });
      const cancelled = await http().post(`/reservations/${r.id}/cancel`).set(auth(guest)).expect(200);
      const account = await http().get(`/reservations/${r.id}/account`).set(auth(guest)).expect(200);
      expect(account.body.lines).toHaveLength(1);
      expect(account.body.total).toBe(cancelled.body.cancellationFee);
    });
  });
});
