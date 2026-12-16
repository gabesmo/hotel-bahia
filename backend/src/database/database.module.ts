import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.js';
import { RoomType } from '../room-types/room-type.entity.js';
import { Room } from '../rooms/room.entity.js';
import { SupplyItem } from '../supplies/supply-item.entity.js';
import { User } from '../users/user.entity.js';
import { SeedService } from './seed.service.js';
import { buildTypeOrmOptions } from './typeorm.config.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        buildTypeOrmOptions(config.get('DATABASE_URL', { infer: true }), config.get('DATABASE_SSL', { infer: true })),
    }),
    TypeOrmModule.forFeature([User, RoomType, Room, SupplyItem]),
  ],
  providers: [SeedService],
})
export class DatabaseModule {}
