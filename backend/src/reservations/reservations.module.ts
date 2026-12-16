import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RoomType } from '../room-types/room-type.entity.js';
import { Room } from '../rooms/room.entity.js';
import { AvailabilityService } from './availability.service.js';
import { Reservation } from './reservation.entity.js';
import { AvailabilityController, ReservationsController } from './reservations.controller.js';
import { ReservationsService } from './reservations.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Reservation, Room, RoomType])],
  controllers: [AvailabilityController, ReservationsController],
  providers: [AvailabilityService, ReservationsService],
})
export class ReservationsModule {}
