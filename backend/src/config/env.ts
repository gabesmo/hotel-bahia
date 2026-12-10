export interface Env {
  NODE_ENV: string;
  PORT: number;
  DATABASE_URL: string;
  DATABASE_SSL: boolean;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  APP_VERSION: string;
  GIT_COMMIT: string;
  SEED_ON_BOOT: boolean;
  SEED_ADMIN_PASSWORD?: string;
  SEED_RECEPTION_PASSWORD?: string;
  SEED_GUEST_PASSWORD?: string;
  LOG_LEVEL: string;
}

/** Valida las variables de entorno al arrancar: falla rápido si falta algo crítico. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const str = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).trim() : undefined);
  const missing: string[] = [];

  const DATABASE_URL = str('DATABASE_URL');
  if (!DATABASE_URL) missing.push('DATABASE_URL');

  const JWT_SECRET = str('JWT_SECRET');
  if (!JWT_SECRET) missing.push('JWT_SECRET');
  else if (JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres');
  }

  if (missing.length) throw new Error(`Faltan variables de entorno: ${missing.join(', ')}`);

  const port = Number(str('PORT') ?? 3000);
  if (!Number.isInteger(port) || port <= 0) throw new Error('PORT inválido');

  return {
    NODE_ENV: str('NODE_ENV') ?? 'development',
    PORT: port,
    DATABASE_URL: DATABASE_URL!,
    DATABASE_SSL: str('DATABASE_SSL') === 'true',
    JWT_SECRET: JWT_SECRET!,
    JWT_EXPIRES_IN: str('JWT_EXPIRES_IN') ?? '8h',
    APP_VERSION: str('APP_VERSION') ?? '0.0.0-dev',
    GIT_COMMIT: str('GIT_COMMIT') ?? 'unknown',
    SEED_ON_BOOT: str('SEED_ON_BOOT') === 'true',
    SEED_ADMIN_PASSWORD: str('SEED_ADMIN_PASSWORD'),
    SEED_RECEPTION_PASSWORD: str('SEED_RECEPTION_PASSWORD'),
    SEED_GUEST_PASSWORD: str('SEED_GUEST_PASSWORD'),
    LOG_LEVEL: str('LOG_LEVEL') ?? 'info',
  };
}
