import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { rethrowDbError } from '../common/db-errors.js';
import { RoomStatus } from '../common/enums.js';
import type { CreateRoomDto, ListRoomsQuery, UpdateRoomDto } from './rooms.dto.js';
import { Room } from './room.entity.js';

const MESSAGES = {
  unique: 'Ya existe una habitación con ese número',
  foreignKey: 'El tipo de habitación indicado no existe',
};

@Injectable()
export class RoomsService {
  constructor(@InjectRepository(Room) private readonly repo: Repository<Room>) {}

  list(query: ListRoomsQuery): Promise<Room[]> {
    return this.repo.find({
      where: {
        ...(query.status && { status: query.status }),
        ...(query.typeId && { typeId: query.typeId }),
        ...(query.floor !== undefined && { floor: query.floor }),
      },
      relations: { type: true },
      order: { number: 'ASC' },
    });
  }

  async get(id: string): Promise<Room> {
    const found = await this.repo.findOne({ where: { id }, relations: { type: true } });
    if (!found) throw new NotFoundException('Habitación no encontrada');
    return found;
  }

  async create(dto: CreateRoomDto): Promise<Room> {
    try {
      const saved = await this.repo.save(
        this.repo.create({ ...dto, status: dto.status ?? RoomStatus.AVAILABLE }),
      );
      return this.get(saved.id);
    } catch (error) {
      rethrowDbError(error, MESSAGES);
    }
  }

  async update(id: string, dto: UpdateRoomDto): Promise<Room> {
    if (Object.keys(dto).length > 0) {
      try {
        const result = await this.repo.update({ id }, dto);
        if (!result.affected) throw new NotFoundException('Habitación no encontrada');
      } catch (error) {
        if (error instanceof NotFoundException) throw error;
        rethrowDbError(error, MESSAGES);
      }
    }
    return this.get(id);
  }

  async setStatus(id: string, status: RoomStatus): Promise<Room> {
    return this.update(id, { status });
  }

  async remove(id: string): Promise<void> {
    try {
      const result = await this.repo.delete({ id });
      if (!result.affected) throw new NotFoundException('Habitación no encontrada');
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      rethrowDbError(error, { foreignKey: 'No se puede eliminar: la habitación tiene reservas asociadas' });
    }
  }
}
