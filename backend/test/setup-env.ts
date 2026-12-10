import { inject } from 'vitest';

// Se ejecuta antes de importar AppModule (ConfigModule.forRoot valida el entorno al importarse).
process.env.DATABASE_URL = inject('databaseUrl');
process.env.DATABASE_SSL = 'false';
process.env.JWT_SECRET = 'secreto-solo-para-pruebas-0123456789abcdef';
process.env.LOG_LEVEL = 'silent';
process.env.SEED_ON_BOOT = 'false';
