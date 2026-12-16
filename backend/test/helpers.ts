import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { Role } from '../src/common/enums.js';

export const PASSWORD = 'Contraseña-de-prueba-1';

export async function createApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );
  await app.init();
  return app;
}

export async function resetData(app: INestApplication): Promise<void> {
  await app.get(DataSource).query('TRUNCATE reservation_charges, room_changes, room_supplies, supply_items, reservations, rooms, room_types, users RESTART IDENTITY CASCADE');
}

/** Crea un usuario con el rol dado directamente en BD y devuelve su JWT. */
export async function tokenFor(app: INestApplication, role: Role, name: string = role.toLowerCase()): Promise<string> {
  const email = `${name}@test.local`;
  await app
    .get(DataSource)
    .query(
      `INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING`,
      [email, await bcrypt.hash(PASSWORD, 4), `Usuario ${role}`, role],
    );
  const res = await request(app.getHttpServer()).post('/auth/login').send({ email, password: PASSWORD });
  return res.body.accessToken as string;
}
