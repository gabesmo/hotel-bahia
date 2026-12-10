import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { Role, RoomStatus } from '../common/enums.js';
import type { Env } from '../config/env.js';
import { RoomType } from '../room-types/room-type.entity.js';
import { Room } from '../rooms/room.entity.js';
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
