import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, RoomStatus } from '../src/common/enums.js';
import { SeedService } from '../src/database/seed.service.js';
import { PASSWORD, createApp, resetData, tokenFor } from './helpers.js';

describe('Hotel Bahía API (e2e)', () => {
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
  });

  const newType = (over: Record<string, unknown> = {}) => ({
    name: 'Doble',
    capacity: 2,
    pricePerNight: 200_000,
    amenities: ['Wi-Fi'],
    ...over,
  });

  describe('operación', () => {
    it('GET /health responde ok con la BD arriba', async () => {
      const res = await http().get('/health').expect(200);
      expect(res.body).toMatchObject({ status: 'ok', db: 'up' });
    });

    it('GET /version expone versión y commit', async () => {
      const res = await http().get('/version').expect(200);
      expect(res.body).toHaveProperty('version');
      expect(res.body).toHaveProperty('commit');
    });

    it('GET /metrics expone formato Prometheus con las peticiones contadas', async () => {
      await http().get('/health');
      const res = await http().get('/metrics').expect(200);
      expect(res.text).toContain('http_requests_total');
      expect(res.text).toContain('process_cpu_user_seconds_total');
    });
  });

  describe('autenticación', () => {
    it('login correcto devuelve JWT y rol', async () => {
      const res = await http()
        .post('/auth/login')
        .send({ email: 'admin@test.local', password: PASSWORD })
        .expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user.role).toBe(Role.ADMIN);
      expect(res.body.user).not.toHaveProperty('passwordHash');
    });

    it('rechaza contraseña incorrecta y usuario inexistente con el mismo 401', async () => {
      const bad = await http().post('/auth/login').send({ email: 'admin@test.local', password: 'nope' });
      const ghost = await http().post('/auth/login').send({ email: 'nadie@test.local', password: 'nope' });
      expect(bad.status).toBe(401);
      expect(ghost.status).toBe(401);
      expect(ghost.body.message).toBe(bad.body.message);
    });

    it('registro crea siempre un Huésped e impide correos duplicados', async () => {
      const body = { email: 'Nuevo@Test.local', password: 'una-clave-larga', name: 'Nuevo Huésped' };
      const res = await http().post('/auth/register').send({ ...body, role: 'ADMIN' }).expect(400);
      expect(res.body.message.join(' ')).toContain('role');
      const ok = await http().post('/auth/register').send(body).expect(201);
      expect(ok.body.user.role).toBe(Role.GUEST);
      await http().post('/auth/register').send(body).expect(409);
    });

    it('rechaza peticiones sin token o con token inválido', async () => {
      await http().get('/rooms').expect(401);
      await http().get('/rooms').set(auth('basura')).expect(401);
      await http().get('/auth/me').set(auth(guest)).expect(200);
    });
  });

  describe('RF-01 catálogo de tipos de habitación', () => {
    it('es público y filtra por huéspedes, tipo y precio', async () => {
      await http().post('/room-types').set(auth(admin)).send(newType({ name: 'Sencilla', capacity: 1, pricePerNight: 100_000 })).expect(201);
      await http().post('/room-types').set(auth(admin)).send(newType()).expect(201);
      await http().post('/room-types').set(auth(admin)).send(newType({ name: 'Suite', capacity: 4, pricePerNight: 500_000 })).expect(201);

      const all = await http().get('/room-types').expect(200);
      expect(all.body.map((t: any) => t.name)).toEqual(['Sencilla', 'Doble', 'Suite']);

      const names = async (qs: string) =>
        (await http().get(`/room-types?${qs}`).expect(200)).body.map((t: any) => t.name);
      expect(await names('guests=3')).toEqual(['Suite']);
      expect(await names('type=dob')).toEqual(['Doble']);
      expect(await names('minPrice=150000&maxPrice=300000')).toEqual(['Doble']);
      expect(await names('type=%25')).toEqual([]); // el % se trata como texto literal
    });

    it('valida los filtros', async () => {
      await http().get('/room-types?guests=0').expect(400);
      await http().get('/room-types?minPrice=500&maxPrice=100').expect(400);
      await http().get('/room-types?foo=bar').expect(400);
    });

    it('devuelve 404 para un tipo inexistente y 400 para un id mal formado', async () => {
      await http().get('/room-types/00000000-0000-4000-8000-000000000000').expect(404);
      await http().get('/room-types/no-es-uuid').expect(400);
    });
  });

  describe('RF-04 inventario de tipos', () => {
    it('solo el Admin puede crear, editar y eliminar', async () => {
      await http().post('/room-types').send(newType()).expect(401);
      await http().post('/room-types').set(auth(guest)).send(newType()).expect(403);
      await http().post('/room-types').set(auth(reception)).send(newType()).expect(403);

      const created = await http().post('/room-types').set(auth(admin)).send(newType()).expect(201);
      const id = created.body.id;
      const patched = await http().patch(`/room-types/${id}`).set(auth(admin)).send({ pricePerNight: 250_000 }).expect(200);
      expect(patched.body.pricePerNight).toBe(250_000);
      expect(patched.body.name).toBe('Doble');
      await http().patch(`/room-types/${id}`).set(auth(reception)).send({ pricePerNight: 1 }).expect(403);
      await http().delete(`/room-types/${id}`).set(auth(admin)).expect(204);
      await http().get(`/room-types/${id}`).expect(404);
    });

    it('valida los datos y rechaza nombres duplicados', async () => {
      await http().post('/room-types').set(auth(admin)).send(newType({ capacity: 0 })).expect(400);
      await http().post('/room-types').set(auth(admin)).send(newType({ pricePerNight: -1 })).expect(400);
      await http().post('/room-types').set(auth(admin)).send(newType({ images: ['no-url'] })).expect(400);
      await http().post('/room-types').set(auth(admin)).send(newType()).expect(201);
      await http().post('/room-types').set(auth(admin)).send(newType()).expect(409);
    });

    it('no permite eliminar un tipo que tiene habitaciones', async () => {
      const type = (await http().post('/room-types').set(auth(admin)).send(newType()).expect(201)).body;
      await http().post('/rooms').set(auth(admin)).send({ number: '101', floor: 1, typeId: type.id }).expect(201);
      await http().delete(`/room-types/${type.id}`).set(auth(admin)).expect(409);
    });
  });

  describe('RF-04 inventario de habitaciones', () => {
    let typeId: string;
    beforeEach(async () => {
      typeId = (await http().post('/room-types').set(auth(admin)).send(newType()).expect(201)).body.id;
    });

    it('el huésped no accede al inventario', async () => {
      await http().get('/rooms').set(auth(guest)).expect(403);
    });

    it('CRUD completo con estado operativo', async () => {
      const created = await http().post('/rooms').set(auth(admin)).send({ number: '101', floor: 1, typeId }).expect(201);
      expect(created.body.status).toBe(RoomStatus.AVAILABLE);
      expect(created.body.type.name).toBe('Doble');
      const id = created.body.id;

      const moved = await http().patch(`/rooms/${id}`).set(auth(admin)).send({ floor: 2, number: '201' }).expect(200);
      expect(moved.body).toMatchObject({ floor: 2, number: '201' });

      for (const status of Object.values(RoomStatus)) {
        const res = await http().patch(`/rooms/${id}/status`).set(auth(reception)).send({ status }).expect(200);
        expect(res.body.status).toBe(status);
      }
      await http().patch(`/rooms/${id}/status`).set(auth(admin)).send({ status: 'ROTA' }).expect(400);
      await http().patch(`/rooms/${id}`).set(auth(reception)).send({ floor: 9 }).expect(403);

      await http().delete(`/rooms/${id}`).set(auth(reception)).expect(403);
      await http().delete(`/rooms/${id}`).set(auth(admin)).expect(204);
      await http().get(`/rooms/${id}`).set(auth(admin)).expect(404);
      await http().delete(`/rooms/${id}`).set(auth(admin)).expect(404);
    });

    it('rechaza número duplicado y tipo inexistente', async () => {
      await http().post('/rooms').set(auth(admin)).send({ number: '101', floor: 1, typeId }).expect(201);
      await http().post('/rooms').set(auth(admin)).send({ number: '101', floor: 1, typeId }).expect(409);
      await http().post('/rooms').set(auth(admin)).send({ number: '102', floor: 1, typeId: '00000000-0000-4000-8000-000000000000' }).expect(409);
      await http().post('/rooms').set(auth(admin)).send({ number: '??', floor: 1, typeId }).expect(400);
    });

    it('lista y filtra por estado, piso y tipo', async () => {
      await http().post('/rooms').set(auth(admin)).send({ number: '101', floor: 1, typeId }).expect(201);
      await http().post('/rooms').set(auth(admin)).send({ number: '201', floor: 2, typeId, status: RoomStatus.MAINTENANCE }).expect(201);
      const list = async (qs = '') => (await http().get(`/rooms${qs}`).set(auth(reception)).expect(200)).body.map((r: any) => r.number);
      expect(await list()).toEqual(['101', '201']);
      expect(await list('?status=MAINTENANCE')).toEqual(['201']);
      expect(await list('?floor=1')).toEqual(['101']);
      expect(await list(`?typeId=${typeId}`)).toEqual(['101', '201']);
    });
  });

  describe('RF-08 datos semilla', () => {
    it('crea 3 tipos y 15 habitaciones y es idempotente', async () => {
      const seed = app.get(SeedService);
      await seed.run();
      await seed.run();
      const types = await http().get('/room-types').expect(200);
      expect(types.body).toHaveLength(3);
      const rooms = await http().get('/rooms').set(auth(admin)).expect(200);
      expect(rooms.body).toHaveLength(15);

      // RF-05: 6 productos y cada habitación dotada con su cantidad inicial.
      const items = await http().get('/supplies/items').set(auth(admin)).expect(200);
      expect(items.body).toHaveLength(6);
      const stock = await http().get(`/supplies/rooms/${rooms.body[0].id}`).set(auth(admin)).expect(200);
      expect(stock.body.find((s: { name: string }) => s.name === 'Toallas')).toMatchObject({ quantity: 4, low: false });
    });
  });
});
