import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomType } from './room-type.entity.js';
import { RoomTypesService } from './room-types.service.js';

function makeQb() {
  const qb: any = { orderBy: vi.fn(() => qb), addOrderBy: vi.fn(() => qb), andWhere: vi.fn(() => qb), getMany: vi.fn().mockResolvedValue([]) };
  return qb;
}

describe('RoomTypesService', () => {
  let repo: any;
  let qb: ReturnType<typeof makeQb>;
  let service: RoomTypesService;

  beforeEach(() => {
    qb = makeQb();
    repo = {
      createQueryBuilder: vi.fn(() => qb),
      findOne: vi.fn(),
      create: vi.fn((x) => x),
      save: vi.fn(async (x) => ({ id: 'id1', ...x })),
      update: vi.fn(),
      delete: vi.fn(),
    };
    service = new RoomTypesService(repo as Repository<RoomType>);
  });

  describe('list', () => {
    it('sin filtros no agrega condiciones', async () => {
      await service.list({});
      expect(qb.andWhere).not.toHaveBeenCalled();
    });

    it('aplica cada filtro con parámetros y escapa comodines LIKE', async () => {
      await service.list({ guests: 2, type: '50%_\\', minPrice: 10, maxPrice: 20 });
      expect(qb.andWhere).toHaveBeenCalledTimes(4);
      expect(qb.andWhere).toHaveBeenCalledWith('t.name ILIKE :type', { type: '%50\\%\\_\\\\%' });
    });

    it('filtros de precio en cero son válidos', async () => {
      await service.list({ minPrice: 0, maxPrice: 0 });
      expect(qb.andWhere).toHaveBeenCalledTimes(2);
    });

    it('rechaza minPrice > maxPrice', () => {
      expect(() => service.list({ minPrice: 5, maxPrice: 1 })).toThrow(BadRequestException);
    });
  });

  it('get lanza 404 si no existe', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.get('x')).rejects.toThrow(NotFoundException);
  });

  it('create traduce nombre duplicado a 409 y propaga otros errores', async () => {
    repo.save.mockRejectedValueOnce({ code: '23505' });
    await expect(service.create({ name: 'A', capacity: 1, pricePerNight: 1 })).rejects.toThrow(ConflictException);
    const boom = new Error('boom');
    repo.save.mockRejectedValueOnce(boom);
    await expect(service.create({ name: 'A', capacity: 1, pricePerNight: 1 })).rejects.toBe(boom);
  });

  describe('update', () => {
    it('actualiza y devuelve el registro', async () => {
      repo.update.mockResolvedValue({ affected: 1 });
      repo.findOne.mockResolvedValue({ id: 'a' });
      await expect(service.update('a', { name: 'N' })).resolves.toEqual({ id: 'a' });
    });
    it('con cuerpo vacío no toca la BD y devuelve el registro', async () => {
      repo.findOne.mockResolvedValue({ id: 'a' });
      await service.update('a', {});
      expect(repo.update).not.toHaveBeenCalled();
    });
    it('404 si no afectó filas; 409 si el nombre choca', async () => {
      repo.update.mockResolvedValueOnce({ affected: 0 });
      await expect(service.update('a', { name: 'N' })).rejects.toThrow(NotFoundException);
      repo.update.mockRejectedValueOnce({ code: '23505' });
      await expect(service.update('a', { name: 'N' })).rejects.toThrow(ConflictException);
    });
  });

  describe('remove', () => {
    it('elimina', async () => {
      repo.delete.mockResolvedValue({ affected: 1 });
      await expect(service.remove('a')).resolves.toBeUndefined();
    });
    it('404 si no existe; 409 si tiene habitaciones', async () => {
      repo.delete.mockResolvedValueOnce({ affected: 0 });
      await expect(service.remove('a')).rejects.toThrow(NotFoundException);
      repo.delete.mockRejectedValueOnce({ code: '23001' });
      await expect(service.remove('a')).rejects.toThrow(ConflictException);
    });
  });
});
