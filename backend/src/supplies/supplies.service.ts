import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { rethrowDbError } from '../common/db-errors.js';
import { Room } from '../rooms/room.entity.js';
import type { CreateSupplyItemDto, UpdateSupplyItemDto } from './supplies.dto.js';
import { SupplyItem } from './supply-item.entity.js';

export interface RoomStockLine {
  itemId: string;
  name: string;
  kind: SupplyItem['kind'];
  unitPrice: number;
  lowStockThreshold: number;
  quantity: number;
  low: boolean;
}

export interface LowStockAlert {
  roomId: string;
  roomNumber: string;
  itemId: string;
  itemName: string;
  quantity: number;
  lowStockThreshold: number;
}

/**
 * RF-05: catálogo de productos y existencias por habitación.
 * Una habitación sin fila para un producto tiene 0 unidades de él.
 */
@Injectable()
export class SuppliesService {
  constructor(
    @InjectRepository(SupplyItem) private readonly items: Repository<SupplyItem>,
    @InjectRepository(Room) private readonly rooms: Repository<Room>,
    private readonly dataSource: DataSource,
  ) {}

  listItems(): Promise<SupplyItem[]> {
    return this.items.find({ order: { kind: 'ASC', name: 'ASC' } });
  }

  /** Crea el producto y dota con `defaultQuantity` a todas las habitaciones existentes. */
  async createItem(dto: CreateSupplyItemDto): Promise<SupplyItem> {
    return this.dataSource.transaction(async (manager) => {
      let item: SupplyItem;
      try {
        item = await manager.save(manager.create(SupplyItem, { ...dto, name: dto.name.trim() }));
      } catch (error) {
        rethrowDbError(error, { unique: 'Ya existe un producto con ese nombre' });
      }
      await manager.query(
        `INSERT INTO room_supplies (room_id, item_id, quantity) SELECT id, $1, $2 FROM rooms`,
        [item.id, item.defaultQuantity],
      );
      return item;
    });
  }

  async updateItem(id: string, dto: UpdateSupplyItemDto): Promise<SupplyItem> {
    // El DTO puede traer propiedades declaradas pero sin valor: solo cuentan las definidas.
    const changes = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) as UpdateSupplyItemDto;
    if (Object.keys(changes).length === 0) throw new BadRequestException('No hay cambios');
    if (changes.name) changes.name = changes.name.trim();
    try {
      const result = await this.items.update({ id }, changes);
      if (!result.affected) throw new NotFoundException('Producto no encontrado');
    } catch (error) {
      rethrowDbError(error, { unique: 'Ya existe un producto con ese nombre' });
    }
    return this.items.findOneByOrFail({ id });
  }

  async roomStock(roomId: string): Promise<RoomStockLine[]> {
    if (!(await this.rooms.existsBy({ id: roomId }))) throw new NotFoundException('Habitación no encontrada');
    const rows: RoomStockLine[] = await this.dataSource.query(
      `SELECT i.id AS "itemId", i.name, i.kind, i.unit_price AS "unitPrice",
              i.low_stock_threshold AS "lowStockThreshold",
              COALESCE(s.quantity, 0) AS quantity,
              COALESCE(s.quantity, 0) <= i.low_stock_threshold AS low
         FROM supply_items i
         LEFT JOIN room_supplies s ON s.item_id = i.id AND s.room_id = $1
        ORDER BY i.kind, i.name`,
      [roomId],
    );
    return rows;
  }

  /** Reposición: fija la cantidad de un producto en una habitación. */
  async setStock(roomId: string, itemId: string, quantity: number): Promise<RoomStockLine[]> {
    const [room, item] = await Promise.all([this.rooms.existsBy({ id: roomId }), this.items.existsBy({ id: itemId })]);
    if (!room) throw new NotFoundException('Habitación no encontrada');
    if (!item) throw new NotFoundException('Producto no encontrado');
    await this.dataSource.query(
      `INSERT INTO room_supplies (room_id, item_id, quantity) VALUES ($1, $2, $3)
       ON CONFLICT (room_id, item_id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now()`,
      [roomId, itemId, quantity],
    );
    return this.roomStock(roomId);
  }

  /** Alerta de existencias bajas: cada habitación y producto en el umbral o por debajo. */
  lowStock(): Promise<LowStockAlert[]> {
    return this.dataSource.query(
      `SELECT r.id AS "roomId", r.number AS "roomNumber", i.id AS "itemId", i.name AS "itemName",
              COALESCE(s.quantity, 0) AS quantity, i.low_stock_threshold AS "lowStockThreshold"
         FROM rooms r
        CROSS JOIN supply_items i
         LEFT JOIN room_supplies s ON s.room_id = r.id AND s.item_id = i.id
        WHERE COALESCE(s.quantity, 0) <= i.low_stock_threshold
        ORDER BY r.number, i.name`,
    );
  }
}
