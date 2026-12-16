import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { Role, RoomStatus, SupplyKind } from '../common/enums.js';
import type { Env } from '../config/env.js';
import { RoomType } from '../room-types/room-type.entity.js';
import { Room } from '../rooms/room.entity.js';
import { SupplyItem } from '../supplies/supply-item.entity.js';
import { User } from '../users/user.entity.js';

const TYPES = [
  {
    name: 'Estándar',
    description: 'Habitación cómoda con vista al jardín, ideal para parejas o viajeros de negocios.',
    capacity: 2,
    pricePerNight: 180_000,
    amenities: ['Wi-Fi', 'Aire acondicionado', 'TV por cable', 'Caja fuerte'],
    images: ['https://picsum.photos/seed/bahia-estandar/800/500'],
    floor: 1,
    prefix: '10',
  },
  {
    name: 'Superior',
    description: 'Espacio amplio con balcón y vista parcial al mar, con zona de estar.',
    capacity: 3,
    pricePerNight: 280_000,
    amenities: ['Wi-Fi', 'Aire acondicionado', 'TV por cable', 'Minibar', 'Balcón'],
    images: ['https://picsum.photos/seed/bahia-superior/800/500'],
    floor: 2,
    prefix: '20',
  },
  {
    name: 'Suite',
    description: 'Suite frente al mar con sala independiente, jacuzzi y desayuno incluido.',
    capacity: 4,
    pricePerNight: 450_000,
    amenities: ['Wi-Fi', 'Aire acondicionado', 'TV por cable', 'Minibar', 'Jacuzzi', 'Vista al mar'],
    images: ['https://picsum.photos/seed/bahia-suite/800/500'],
    floor: 3,
    prefix: '30',
  },
];

/** RF-05: dotación (no se cobra) y minibar (se carga a la cuenta). Precios en pesos. */
const SUPPLIES = [
  { name: 'Toallas', kind: SupplyKind.AMENITY, unitPrice: 0, defaultQuantity: 4, lowStockThreshold: 2 },
  { name: 'Kit de aseo', kind: SupplyKind.AMENITY, unitPrice: 0, defaultQuantity: 2, lowStockThreshold: 1 },
  { name: 'Agua mineral', kind: SupplyKind.MINIBAR, unitPrice: 6_000, defaultQuantity: 4, lowStockThreshold: 1 },
  { name: 'Gaseosa', kind: SupplyKind.MINIBAR, unitPrice: 7_000, defaultQuantity: 4, lowStockThreshold: 1 },
  { name: 'Cerveza', kind: SupplyKind.MINIBAR, unitPrice: 12_000, defaultQuantity: 4, lowStockThreshold: 1 },
  { name: 'Snack', kind: SupplyKind.MINIBAR, unitPrice: 9_000, defaultQuantity: 3, lowStockThreshold: 1 },
];

/**
 * Datos semilla idempotentes (RF-08): 3 tipos y 15 habitaciones.
 * Las cuentas de personal solo se crean si SEED_*_PASSWORD está definido en el entorno;
 * no hay contraseñas por defecto en el código.
 */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    @InjectRepository(RoomType) private readonly types: Repository<RoomType>,
    @InjectRepository(Room) private readonly rooms: Repository<Room>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(SupplyItem) private readonly supplies: Repository<SupplyItem>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get('SEED_ON_BOOT', { infer: true })) return;
    await this.run();
  }

  async run(): Promise<void> {
    for (const spec of TYPES) {
      const { floor, prefix, ...data } = spec;
      let type = await this.types.findOne({ where: { name: data.name } });
      if (!type) type = await this.types.save(this.types.create(data));
      for (let i = 1; i <= 5; i++) {
        const number = `${prefix}${i}`;
        if (await this.rooms.existsBy({ number })) continue;
        await this.rooms.save(
          this.rooms.create({ number, floor, typeId: type.id, status: RoomStatus.AVAILABLE }),
        );
      }
    }
    for (const spec of SUPPLIES) {
      if (!(await this.supplies.existsBy({ name: spec.name }))) await this.supplies.save(this.supplies.create(spec));
    }
    // Dota con la cantidad inicial las habitaciones que aún no tienen fila para un producto
    // (habitaciones o productos nuevos). Nunca pisa existencias que ya se están usando.
    await this.supplies.query(
      `INSERT INTO room_supplies (room_id, item_id, quantity)
       SELECT r.id, i.id, i.default_quantity FROM rooms r CROSS JOIN supply_items i
       ON CONFLICT (room_id, item_id) DO NOTHING`,
    );
    await this.seedUser('admin@hotelbahia.test', 'Administrador', Role.ADMIN, 'SEED_ADMIN_PASSWORD');
    await this.seedUser('recepcion@hotelbahia.test', 'Recepción', Role.RECEPTIONIST, 'SEED_RECEPTION_PASSWORD');
    await this.seedUser('huesped@hotelbahia.test', 'Huésped de prueba', Role.GUEST, 'SEED_GUEST_PASSWORD');
    this.logger.log('Datos semilla verificados');
  }

  private async seedUser(
    email: string,
    name: string,
    role: Role,
    passwordKey: 'SEED_ADMIN_PASSWORD' | 'SEED_RECEPTION_PASSWORD' | 'SEED_GUEST_PASSWORD',
  ): Promise<void> {
    const password = this.config.get(passwordKey, { infer: true });
    if (!password) return;
    if (await this.users.existsBy({ email })) return;
    await this.users.save(
      this.users.create({ email, name, role, passwordHash: await bcrypt.hash(password, 10) }),
    );
  }
}
