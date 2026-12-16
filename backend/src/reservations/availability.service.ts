import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type SelectQueryBuilder } from 'typeorm';
import { ACTIVE_RESERVATION_STATUSES, RoomStatus } from '../common/enums.js';
import { addDays, quoteStay, validateStay, type Quote } from '../common/stay.js';
import { RoomType } from '../room-types/room-type.entity.js';
import { Room } from '../rooms/room.entity.js';
import { Reservation } from './reservation.entity.js';

const ACTIVE = ACTIVE_RESERVATION_STATUSES.map((s) => `'${s}'`).join(', ');

/**
 * Condición SQL "la habitación `alias` está libre entre :checkIn y :checkOut": no está en
 * mantenimiento (RF-04) y no tiene reservas activas con noches en común. Usa los parámetros
 * con nombre `checkIn` y `checkOut`.
 */
export function roomIsFreeSql(alias: string): string {
  return `${alias}.status <> '${RoomStatus.MAINTENANCE}' AND NOT EXISTS (
    SELECT 1 FROM reservations x
    WHERE x.room_id = ${alias}.id
      AND x.status IN (${ACTIVE})
      AND daterange(x.check_in, x.check_out, '[)') && daterange(CAST(:checkIn AS date), CAST(:checkOut AS date), '[)')
  )`;
}

export interface TypeAvailability extends RoomType {
  availableRooms: number;
  quote: Quote;
}

export interface CalendarReservation {
  id: string;
  code: string;
  status: string;
  roomId: string;
  checkIn: string;
  checkOut: string;
  guestName: string;
}

@Injectable()
export class AvailabilityService {
  constructor(
    @InjectRepository(Room) private readonly rooms: Repository<Room>,
    @InjectRepository(RoomType) private readonly types: Repository<RoomType>,
    @InjectRepository(Reservation) private readonly reservations: Repository<Reservation>,
  ) {}

  /** Habitaciones libres en el rango, ordenadas por número. */
  freeRooms(checkIn: string, checkOut: string, roomTypeId?: string): Promise<Room[]> {
    validateStay(checkIn, checkOut);
    return this.freeRoomsQuery(checkIn, checkOut, roomTypeId).leftJoinAndSelect('r.type', 'type').getMany();
  }

  /** RF-02 público: cada tipo con cuántas habitaciones quedan libres y el precio de la estadía. */
  async byType(checkIn: string, checkOut: string, guests?: number): Promise<{ checkIn: string; checkOut: string; types: TypeAvailability[] }> {
    validateStay(checkIn, checkOut);
    const typesQb = this.types.createQueryBuilder('t').orderBy('t.pricePerNight', 'ASC').addOrderBy('t.name');
    if (guests !== undefined) typesQb.where('t.capacity >= :guests', { guests });
    const [types, counts] = await Promise.all([
      typesQb.getMany(),
      this.freeRoomsQuery(checkIn, checkOut)
        .orderBy()
        .select('r.type_id', 'typeId')
        .addSelect('COUNT(*)::int', 'free')
        .groupBy('r.type_id')
        .getRawMany<{ typeId: string; free: number }>(),
    ]);
    const free = new Map(counts.map((c) => [c.typeId, c.free]));
    return {
      checkIn,
      checkOut,
      types: types.map((t) => ({ ...t, availableRooms: free.get(t.id) ?? 0, quote: quoteStay(t.pricePerNight, checkIn, checkOut) })),
    };
  }

  /** RF-02 recepción: habitaciones y reservas activas o pasadas que tocan el mes indicado. */
  async calendar(month: string): Promise<{ month: string; from: string; to: string; rooms: Room[]; reservations: CalendarReservation[] }> {
    const from = `${month}-01`;
    const [year, mm] = month.split('-').map(Number);
    if (year < 2000 || year > 2100) throw new BadRequestException('Año fuera de rango');
    const to = mm === 12 ? `${year + 1}-01-01` : `${year}-${String(mm + 1).padStart(2, '0')}-01`;

    const [rooms, reservations] = await Promise.all([
      this.rooms.find({ relations: { type: true }, order: { number: 'ASC' } }),
      this.reservations
        .createQueryBuilder('x')
        .innerJoin('x.guest', 'g')
        .select('x.id', 'id')
        .addSelect('x.code', 'code')
        .addSelect('x.status', 'status')
        .addSelect('x.room_id', 'roomId')
        .addSelect(`to_char(x.check_in, 'YYYY-MM-DD')`, 'checkIn')
        .addSelect(`to_char(x.check_out, 'YYYY-MM-DD')`, 'checkOut')
        .addSelect('g.name', 'guestName')
        .where(`x.status <> 'CANCELLED'`)
        .andWhere(`daterange(x.check_in, x.check_out, '[)') && daterange(CAST(:from AS date), CAST(:to AS date), '[)')`, { from, to })
        .orderBy('x.check_in', 'ASC')
        .getRawMany<CalendarReservation>(),
    ]);
    return { month, from, to: addDays(to, -1), rooms, reservations };
  }

  private freeRoomsQuery(checkIn: string, checkOut: string, roomTypeId?: string): SelectQueryBuilder<Room> {
    const qb = this.rooms
      .createQueryBuilder('r')
      .where(roomIsFreeSql('r'), { checkIn, checkOut })
      .orderBy('r.number', 'ASC');
    if (roomTypeId) qb.andWhere('r.type_id = :roomTypeId', { roomTypeId });
    return qb;
  }
}
