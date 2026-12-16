import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Room } from '../rooms/room.entity.js';
import { SuppliesController } from './supplies.controller.js';
import { SuppliesService } from './supplies.service.js';
import { SupplyItem } from './supply-item.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([SupplyItem, Room])],
  controllers: [SuppliesController],
  providers: [SuppliesService],
})
export class SuppliesModule {}
