import { randomInt } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type SelectQueryBuilder } from 'typeorm';
import type { AuthUser } from '../auth/auth.decorators.js';
import { isExclusionViolation, isUniqueViolation } from '../common/db-errors.js';
import { ReservationStatus, Role, RoomStatus } from '../common/enums.js';
import { cancellationFee, freeCancellationDeadline, hotelToday, quoteStay, validateStay } from '../common/stay.js';
import { RoomType } from '../room-types/room-type.entity.js';
import { Room } from '../rooms/room.entity.js';
import { AvailabilityService } from './availability.service.js';
import { Reservation } from './reservation.entity.js';
import type { CreateReservationDto, ListReservationsQuery } from './reservations.dto.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I para dictarlo sin errores
const CODE_ATTEMPTS = 5;

/** Avances permitidos por recepción. Desde Finalizada o Cancelada no se sale. */
const NEXT_STATUS: Partial<Record<ReservationStatus, ReservationStatus>> = {
  [ReservationStatus.PENDING]: ReservationStatus.CONFIRMED,
  [ReservationStatus.CONFIRMED]: ReservationStatus.CHECKED_IN,
  [ReservationStatus.CHECKED_IN]: ReservationStatus.COMPLETED,
};

const CANCELLABLE = [ReservationStatus.PENDING, ReservationStatus.CONFIRMED];

/** Estado en que queda la habitación tras el check-in y el check-out. */
const ROOM_AFTER: Partial<Record<ReservationStatus, RoomStatus>> = {
  [ReservationStatus.CHECKED_IN]: RoomStatus.OCCUPIED,
  [ReservationStatus.COMPLETED]: RoomStatus.CLEANING,
};

export const ROOM_STATUS_TEXT: Record<RoomStatus, string> = {
  [RoomStatus.AVAILABLE]: 'disponible',
  [RoomStatus.OCCUPIED]: 'ocupada',
  [RoomStatus.CLEANING]: 'en limpieza',
  [RoomStatus.MAINTENANCE]: 'en mantenimiento',
};

export function generateCode(): string {
  let code = 'HB-';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

export type ReservationView = Reservation & { freeCancellationUntil: string };

const isStaff = (user: AuthUser) => user.role === Role.ADMIN || user.role === Role.RECEPTIONIST;

@Injectable()
export class ReservationsService {
  constructor(
    @InjectRepository(Reservation) private readonly repo: Repository<Reservation>,
    @InjectRepository(Room) private readonly rooms: Repository<Room>,
    @InjectRepository(RoomType) private readonly types: Repository<RoomType>,
    private readonly availability: AvailabilityService,
  ) {}

  /**
   * RF-03 / RF-09. No se consulta "¿está libre?" para luego insertar: dos peticiones simultáneas
   * pasarían ambas la consulta. Cada intento bloquea la fila de la habitación y luego inserta; la
   * restricción de exclusión de la base de datos rechaza la reserva que se solapa. Si se reservó un
   * tipo, se prueba la siguiente habitación libre de ese tipo.
   */
  async create(user: AuthUser, dto: CreateReservationDto): Promise<ReservationView> {
    if (dto.roomId && dto.roomTypeId) throw new BadRequestException('Indica roomTypeId o roomId, no ambos');
    const nights = validateStay(dto.checkIn, dto.checkOut);

    let type: RoomType;
    let candidates: Room[];
    if (dto.roomId) {
      const room = await this.rooms.findOne({ where: { id: dto.roomId }, relations: { type: true } });
      if (!room?.type) throw new NotFoundException('Habitación no encontrada');
      if (room.status === RoomStatus.MAINTENANCE) throw new ConflictException('La habitación está en mantenimiento y no se puede reservar');
      type = room.type;
      candidates = [room];
    } else {
      const found = await this.types.findOne({ where: { id: dto.roomTypeId } });
      if (!found) throw new NotFoundException('Tipo de habitación no encontrado');
      type = found;
      candidates = await this.availability.freeRooms(dto.checkIn, dto.checkOut, type.id);
    }

    if (dto.guests > type.capacity) {
      throw new BadRequestException(`La habitación ${type.name} admite hasta ${type.capacity} huéspedes`);
    }

    const quote = quoteStay(type.pricePerNight, dto.checkIn, dto.checkOut);
    for (const room of candidates) {
      const id = await this.insert({
        roomId: room.id,
        guestId: user.id,
        checkIn: dto.checkIn,
        checkOut: dto.checkOut,
        guests: dto.guests,
        nights,
        pricePerNight: type.pricePerNight,
        baseAmount: quote.baseAmount,
        surchargeAmount: quote.surchargeAmount,
        totalAmount: quote.totalAmount,
        status: ReservationStatus.PENDING,
      });
      if (id) return this.get(id, user);
    }
    throw new ConflictException(
      dto.roomId
        ? 'La habitación ya está reservada en esas fechas'
        : `No hay habitaciones ${type.name} disponibles en esas fechas`,
    );
  }

  /**
   * Inserta con un código único; devuelve null si la habitación ya no se puede reservar (otra
   * reserva activa con noches en común, o se puso en mantenimiento entretanto).
   *
   * El `FOR UPDATE` sobre la habitación pone en fila a quienes reservan esa misma habitación.
   * Sin él, varias inserciones simultáneas sobre la restricción de exclusión pueden terminar en
   * un deadlock de PostgreSQL (40P01) en vez del rechazo limpio por solapamiento (23P01).
   * La transacción solo hace estas dos sentencias, así que el bloqueo dura milisegundos.
   */
  private async insert(data: Partial<Reservation> & { roomId: string }): Promise<string | null> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.repo.manager.transaction(async (manager) => {
          const [room] = await manager.query('SELECT status FROM rooms WHERE id = $1 FOR UPDATE', [data.roomId]);
          if (!room || room.status === RoomStatus.MAINTENANCE) return null;
          const result = await manager.insert(Reservation, { ...data, code: generateCode() });
          return result.identifiers[0].id as string;
        });
      } catch (error) {
        if (isExclusionViolation(error)) return null;
        if (isUniqueViolation(error) && attempt < CODE_ATTEMPTS) continue;
        throw error;
      }
    }
  }

  /** El huésped ve solo las suyas; recepción y administración, cualquiera. Ajenas: 404. */
  async get(id: string, user: AuthUser): Promise<ReservationView> {
    const qb = this.baseQuery(isStaff(user)).where('x.id = :id', { id });
    if (!isStaff(user)) qb.andWhere('x.guest_id = :guestId', { guestId: user.id });
    const found = await qb.getOne();
    if (!found) throw new NotFoundException('Reserva no encontrada');
    return present(found);
  }

  async mine(user: AuthUser): Promise<ReservationView[]> {
    const list = await this.baseQuery(false)
      .where('x.guest_id = :guestId', { guestId: user.id })
      .orderBy('x.check_in', 'DESC')
      .addOrderBy('x.created_at', 'DESC')
      .getMany();
    return list.map(present);
  }

  async list(query: ListReservationsQuery): Promise<ReservationView[]> {
    const qb = this.baseQuery(true).orderBy('x.check_in', 'ASC').addOrderBy('room.number', 'ASC');
    if (query.status) qb.andWhere('x.status = :status', { status: query.status });
    if (query.code) qb.andWhere('x.code = :code', { code: query.code.trim().toUpperCase() });
    if (query.from) qb.andWhere('x.check_out > :from', { from: query.from });
    if (query.to) qb.andWhere('x.check_in < :to', { to: query.to });
    return (await qb.getMany()).map(present);
  }

  /** Sin cargo hasta 48 h antes de la llegada; después se cobra la primera noche. */
  async cancel(id: string, user: AuthUser, now: Date = new Date()): Promise<ReservationView> {
    const reservation = await this.get(id, user);
    if (!CANCELLABLE.includes(reservation.status)) {
      throw new ConflictException('Solo se pueden cancelar reservas pendientes o confirmadas');
    }
    const fee = cancellationFee(reservation.pricePerNight, reservation.checkIn, now);
    // Actualización condicional: si otra petición cambió el estado entre la lectura y aquí, no se pisa.
    const result = await this.repo.update(
      { id, status: In(CANCELLABLE) },
      { status: ReservationStatus.CANCELLED, cancellationFee: fee, cancelledAt: now },
    );
    if (!result.affected) throw new ConflictException('La reserva cambió de estado; vuelve a intentarlo');
    return this.get(id, user);
  }

  /**
   * Recepción: Pendiente → Confirmada → En curso (check-in) → Finalizada (check-out).
   * El check-in exige la habitación Disponible y la pasa a Ocupada; el check-out la deja En limpieza.
   * Reserva y habitación cambian en la misma transacción.
   */
  async advance(id: string, user: AuthUser, status: ReservationStatus): Promise<ReservationView> {
    const reservation = await this.get(id, user);
    if (NEXT_STATUS[reservation.status] !== status) {
      throw new ConflictException(`No se puede pasar de ${reservation.status} a ${status}`);
    }
    if (status === ReservationStatus.CHECKED_IN && hotelToday() < reservation.checkIn) {
      throw new ConflictException('El check-in solo se puede hacer desde la fecha de llegada');
    }
    await this.repo.manager.transaction(async (manager) => {
      if (status === ReservationStatus.CHECKED_IN) {
        const [room] = await manager.query('SELECT number, status FROM rooms WHERE id = $1 FOR UPDATE', [reservation.roomId]);
        if (room.status !== RoomStatus.AVAILABLE) {
          throw new ConflictException(`La habitación ${room.number} está ${ROOM_STATUS_TEXT[room.status as RoomStatus]}; no se puede hacer el check-in`);
        }
      }
      const result = await manager.update(Reservation, { id, status: reservation.status }, { status });
      if (!result.affected) throw new ConflictException('La reserva cambió de estado; vuelve a intentarlo');
      const roomStatus = ROOM_AFTER[status];
      if (roomStatus) await manager.update(Room, { id: reservation.roomId }, { status: roomStatus });
    });
    return this.get(id, user);
  }

  /** Incluye habitación y tipo; con `withGuest`, el nombre y correo del huésped (nunca su hash). */
  private baseQuery(withGuest: boolean): SelectQueryBuilder<Reservation> {
    const qb = this.repo
      .createQueryBuilder('x')
      .leftJoinAndSelect('x.room', 'room')
      .leftJoinAndSelect('room.type', 'type');
    if (withGuest) qb.leftJoin('x.guest', 'guest').addSelect(['guest.id', 'guest.name', 'guest.email']);
    return qb;
  }
}

function present(reservation: Reservation): ReservationView {
  return Object.assign(reservation, {
    freeCancellationUntil: freeCancellationDeadline(reservation.checkIn).toISOString(),
  });
}
