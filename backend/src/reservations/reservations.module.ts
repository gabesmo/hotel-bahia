import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RoomType } from '../room-types/room-type.entity.js';
import { Room } from '../rooms/room.entity.js';
import { SupplyItem } from '../supplies/supply-item.entity.js';
import { AvailabilityService } from './availability.service.js';
import { ReservationCharge } from './reservation-charge.entity.js';
import { Reservation } from './reservation.entity.js';
import { AvailabilityController, ReservationsController } from './reservations.controller.js';
import { ReservationsService } from './reservations.service.js';
import { RoomChange } from './room-change.entity.js';
import { StayService } from './stay.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Reservation, Room, RoomType, SupplyItem, ReservationCharge, RoomChange])],
  controllers: [AvailabilityController, ReservationsController],
  providers: [AvailabilityService, ReservationsService, StayService],
})
export class ReservationsModule {}
