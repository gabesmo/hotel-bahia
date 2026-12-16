import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { rethrowDbError } from '../common/db-errors.js';
import { validateStay } from '../common/stay.js';
import { roomIsFreeSql } from '../reservations/availability.service.js';
import type { CreateRoomTypeDto, ListRoomTypesQuery, UpdateRoomTypeDto } from './room-types.dto.js';
import { RoomType } from './room-type.entity.js';

@Injectable()
export class RoomTypesService {
  constructor(@InjectRepository(RoomType) private readonly repo: Repository<RoomType>) {}

  list(query: ListRoomTypesQuery): Promise<RoomType[]> {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw new BadRequestException('minPrice no puede ser mayor que maxPrice');
    }
    if ((query.checkIn === undefined) !== (query.checkOut === undefined)) {
      throw new BadRequestException('Para filtrar por fechas indica checkIn y checkOut');
    }
    const qb = this.repo.createQueryBuilder('t').orderBy('t.pricePerNight', 'ASC').addOrderBy('t.name');
    if (query.guests !== undefined) qb.andWhere('t.capacity >= :guests', { guests: query.guests });
    if (query.type) qb.andWhere('t.name ILIKE :type', { type: `%${escapeLike(query.type)}%` });
    if (query.minPrice !== undefined) qb.andWhere('t.pricePerNight >= :min', { min: query.minPrice });
    if (query.maxPrice !== undefined) qb.andWhere('t.pricePerNight <= :max', { max: query.maxPrice });
    if (query.checkIn !== undefined && query.checkOut !== undefined) {
      validateStay(query.checkIn, query.checkOut);
      qb.andWhere(`EXISTS (SELECT 1 FROM rooms fr WHERE fr.type_id = t.id AND ${roomIsFreeSql('fr')})`, {
        checkIn: query.checkIn,
        checkOut: query.checkOut,
      });
    }
    return qb.getMany();
  }

  async get(id: string): Promise<RoomType> {
    const found = await this.repo.findOne({ where: { id } });
    if (!found) throw new NotFoundException('Tipo de habitación no encontrado');
    return found;
  }

  async create(dto: CreateRoomTypeDto): Promise<RoomType> {
    try {
      return await this.repo.save(this.repo.create(dto));
    } catch (error) {
      rethrowDbError(error, { unique: 'Ya existe un tipo con ese nombre' });
    }
  }

  async update(id: string, dto: UpdateRoomTypeDto): Promise<RoomType> {
    if (Object.keys(dto).length > 0) {
      try {
        const result = await this.repo.update({ id }, dto);
        if (!result.affected) throw new NotFoundException('Tipo de habitación no encontrado');
      } catch (error) {
        if (error instanceof NotFoundException) throw error;
        rethrowDbError(error, { unique: 'Ya existe un tipo con ese nombre' });
      }
    }
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    try {
      const result = await this.repo.delete({ id });
      if (!result.affected) throw new NotFoundException('Tipo de habitación no encontrado');
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      rethrowDbError(error, { foreignKey: 'No se puede eliminar: hay habitaciones de este tipo' });
    }
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
