import type { DataSourceOptions } from 'typeorm';
import { ReservationCharge } from '../reservations/reservation-charge.entity.js';
import { Reservation } from '../reservations/reservation.entity.js';
import { RoomChange } from '../reservations/room-change.entity.js';
import { Room } from '../rooms/room.entity.js';
import { RoomType } from '../room-types/room-type.entity.js';
import { RoomSupply } from '../supplies/room-supply.entity.js';
import { SupplyItem } from '../supplies/supply-item.entity.js';
import { User } from '../users/user.entity.js';
import { Init1700000000000 } from './migrations/1700000000000-init.js';
import { Reservations1700000000001 } from './migrations/1700000000001-reservations.js';
import { StayOperations1700000000002 } from './migrations/1700000000002-stay-operations.js';

export const ENTITIES = [User, RoomType, Room, Reservation, SupplyItem, RoomSupply, ReservationCharge, RoomChange];
export const MIGRATIONS = [Init1700000000000, Reservations1700000000001, StayOperations1700000000002];

export function buildTypeOrmOptions(databaseUrl: string, ssl: boolean): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
    ssl: ssl ? { rejectUnauthorized: false } : false,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    migrationsRun: true,
    synchronize: false,
  };
}
