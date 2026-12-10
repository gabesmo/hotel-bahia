import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

const base = { DATABASE_URL: 'postgres://u:p@localhost/db', JWT_SECRET: 'x'.repeat(32) };

describe('validateEnv', () => {
  it('aplica valores por defecto', () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({
      PORT: 3000,
      NODE_ENV: 'development',
      APP_VERSION: '0.0.0-dev',
      GIT_COMMIT: 'unknown',
      DATABASE_SSL: false,
      SEED_ON_BOOT: false,
      LOG_LEVEL: 'info',
      JWT_EXPIRES_IN: '8h',
    });
  });

  it('lee los valores indicados', () => {
    const env = validateEnv({
      ...base,
      PORT: '8080',
      DATABASE_SSL: 'true',
      SEED_ON_BOOT: 'true',
      APP_VERSION: '1.2.3',
      GIT_COMMIT: 'abc1234',
    });
    expect(env).toMatchObject({ PORT: 8080, DATABASE_SSL: true, SEED_ON_BOOT: true, APP_VERSION: '1.2.3', GIT_COMMIT: 'abc1234' });
  });

  it('falla si faltan variables críticas', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL, JWT_SECRET/);
    expect(() => validateEnv({ DATABASE_URL: 'x' })).toThrow(/JWT_SECRET/);
  });

  it('rechaza un JWT_SECRET corto', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'corto' })).toThrow(/32 caracteres/);
  });

  it('rechaza un PORT inválido', () => {
    expect(() => validateEnv({ ...base, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => validateEnv({ ...base, PORT: '-1' })).toThrow(/PORT/);
  });
});
