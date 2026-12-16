import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthUser } from '../auth/auth.decorators.js';
import { isExclusionViolation } from '../common/db-errors.js';
import { ReservationStatus, RoomStatus, SupplyKind } from '../common/enums.js';
import { Room } from '../rooms/room.entity.js';
import { SupplyItem } from '../supplies/supply-item.entity.js';
import { type Account, buildAccount } from './account.js';
import { renderAccountPdf } from './account-pdf.js';
import { ReservationCharge } from './reservation-charge.entity.js';
import { Reservation } from './reservation.entity.js';
import type { AddChargeDto, ChangeRoomDto } from './reservations.dto.js';
import { ROOM_STATUS_TEXT, ReservationsService, type ReservationView } from './reservations.service.js';
import { RoomChange } from './room-change.entity.js';

const MOVABLE = [ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN];

/** RF-06 (cambio de habitación y cuenta) y RF-05 (consumos del minibar que se cargan a la cuenta). */
@Injectable()
export class StayService {
  constructor(
    private readonly reservations: ReservationsService,
    @InjectRepository(Reservation) private readonly repo: Repository<Reservation>,
    @InjectRepository(Room) private readonly rooms: Repository<Room>,
    @InjectRepository(SupplyItem) private readonly items: Repository<SupplyItem>,
    @InjectRepository(ReservationCharge) private readonly charges: Repository<ReservationCharge>,
    @InjectRepository(RoomChange) private readonly changes: Repository<RoomChange>,
  ) {}

  /**
   * Cambio de habitación. Se conserva el precio pactado de la reserva. Si el huésped ya está
   * alojado, la habitación nueva debe estar Disponible: pasa a Ocupada y la anterior a En limpieza.
   * La restricción de exclusión de la tabla impide mover la reserva a una habitación ya reservada.
   */
  async changeRoom(id: string, user: AuthUser, dto: ChangeRoomDto): Promise<ReservationView> {
    const reservation = await this.reservations.get(id, user);
    if (!MOVABLE.includes(reservation.status)) {
      throw new ConflictException('Solo se puede cambiar la habitación de reservas pendientes, confirmadas o en curso');
    }
    if (dto.roomId === reservation.roomId) throw new BadRequestException('La reserva ya está en esa habitación');
    const target = await this.rooms.findOne({ where: { id: dto.roomId }, relations: { type: true } });
    if (!target?.type) throw new NotFoundException('Habitación no encontrada');
    if (reservation.guests > target.type.capacity) {
      throw new BadRequestException(`La habitación ${target.number} admite hasta ${target.type.capacity} huéspedes`);
    }
    const inHouse = reservation.status === ReservationStatus.CHECKED_IN;

    try {
      await this.repo.manager.transaction(async (manager) => {
        // Bloqueo en orden fijo (por id) para que dos cambios cruzados no se bloqueen entre sí.
        const locked: { id: string; status: RoomStatus }[] = await manager.query(
          'SELECT id, status FROM rooms WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
          [[reservation.roomId, target.id]],
        );
        const targetStatus = locked.find((r) => r.id === target.id)!.status;
        if (targetStatus === RoomStatus.MAINTENANCE) {
          throw new ConflictException(`La habitación ${target.number} está en mantenimiento`);
        }
        if (inHouse && targetStatus !== RoomStatus.AVAILABLE) {
          throw new ConflictException(`La habitación ${target.number} está ${ROOM_STATUS_TEXT[targetStatus]}`);
        }
        const result = await manager.update(Reservation, { id, status: reservation.status, roomId: reservation.roomId }, { roomId: target.id });
        if (!result.affected) throw new ConflictException('La reserva cambió; vuelve a intentarlo');
        await manager.insert(RoomChange, {
          reservationId: id,
          fromRoomId: reservation.roomId,
          toRoomId: target.id,
          reason: dto.reason?.trim() || null,
          changedBy: user.id,
        });
        if (inHouse) {
          await manager.update(Room, { id: reservation.roomId }, { status: RoomStatus.CLEANING });
          await manager.update(Room, { id: target.id }, { status: RoomStatus.OCCUPIED });
        }
      });
    } catch (error) {
      if (isExclusionViolation(error)) {
        throw new ConflictException(`La habitación ${target.number} ya está reservada en esas fechas`);
      }
      throw error;
    }
    return this.reservations.get(id, user);
  }

  /**
   * Consumo del minibar: descuenta las existencias de la habitación y lo carga a la cuenta.
   * El descuento es condicional (`quantity >= n`), así dos consumos simultáneos nunca dejan
   * existencias negativas ni cobran algo que no había.
   */
  async addCharge(id: string, user: AuthUser, dto: AddChargeDto): Promise<Account> {
    await this.reservations.get(id, user);
    const item = await this.items.findOneBy({ id: dto.itemId });
    if (!item) throw new NotFoundException('Producto no encontrado');
    if (item.kind !== SupplyKind.MINIBAR) {
      throw new BadRequestException('Solo los productos del minibar se cargan a la cuenta');
    }

    await this.repo.manager.transaction(async (manager) => {
      const [row] = await manager.query(
        `SELECT x.status, x.room_id AS "roomId", r.number
           FROM reservations x JOIN rooms r ON r.id = x.room_id
          WHERE x.id = $1 FOR UPDATE OF x`,
        [id],
      );
      if (row.status !== ReservationStatus.CHECKED_IN) {
        throw new ConflictException('Solo se cargan consumos a una estadía en curso');
      }
      const [, affected] = await manager.query(
        `UPDATE room_supplies SET quantity = quantity - $3, updated_at = now()
          WHERE room_id = $1 AND item_id = $2 AND quantity >= $3`,
        [row.roomId, item.id, dto.quantity],
      );
      if (!affected) {
        const [stock] = await manager.query('SELECT quantity FROM room_supplies WHERE room_id = $1 AND item_id = $2', [row.roomId, item.id]);
        throw new ConflictException(
          `No hay existencias suficientes de ${item.name} en la habitación ${row.number} (quedan ${stock?.quantity ?? 0})`,
        );
      }
      await manager.insert(ReservationCharge, {
        reservationId: id,
        itemId: item.id,
        description: `Minibar: ${item.name}`,
        quantity: dto.quantity,
        unitPrice: item.unitPrice,
        amount: item.unitPrice * dto.quantity,
        createdBy: user.id,
      });
    });
    return this.account(id, user);
  }

  /** Cuenta de la estadía: hospedaje + consumos. El huésped solo ve la suya (ajena: 404). */
  async account(id: string, user: AuthUser, now: Date = new Date()): Promise<Account> {
    await this.reservations.get(id, user);
    const reservation = await this.repo
      .createQueryBuilder('x')
      .leftJoinAndSelect('x.room', 'room')
      .leftJoinAndSelect('room.type', 'type')
      .leftJoin('x.guest', 'guest')
      .addSelect(['guest.id', 'guest.name', 'guest.email'])
      .where('x.id = :id', { id })
      .getOneOrFail();
    const [charges, changes] = await Promise.all([
      this.charges.find({ where: { reservationId: id }, order: { createdAt: 'ASC' } }),
      this.changes.find({ where: { reservationId: id }, relations: { fromRoom: true, toRoom: true }, order: { changedAt: 'ASC' } }),
    ]);
    return buildAccount(
      reservation,
      charges,
      changes.map((c) => ({ fromRoom: c.fromRoom!.number, toRoom: c.toRoom!.number, reason: c.reason, changedAt: c.changedAt })),
      now,
    );
  }

  async accountPdf(id: string, user: AuthUser): Promise<{ code: string; pdf: Buffer }> {
    const account = await this.account(id, user);
    return { code: account.reservation.code, pdf: await renderAccountPdf(account) };
  }
}
