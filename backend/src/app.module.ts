import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module.js';
import { validateEnv, type Env } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { OpsModule } from './ops/ops.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ReservationsModule } from './reservations/reservations.module.js';
import { RoomTypesModule } from './room-types/room-types.module.js';
import { RoomsModule } from './rooms/rooms.module.js';
import { SuppliesModule } from './supplies/supplies.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Registros JSON a stdout (visibles en la plataforma). Nunca se registran credenciales.
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          redact: ['req.headers.authorization', 'req.headers.cookie', 'req.body.password'],
          autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/metrics' },
        },
      }),
    }),
    DatabaseModule,
    AuthModule,
    RoomTypesModule,
    RoomsModule,
    ReservationsModule,
    SuppliesModule,
    ReportsModule,
    OpsModule,
  ],
})
export class AppModule {}
