import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { ReservationStatus } from '../common/enums.js';
import { Room } from '../rooms/room.entity.js';
import { User } from '../users/user.entity.js';

@Entity('reservations')
export class Reservation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Código legible que se entrega al huésped (p. ej. HB-7K3Q9X). */
  @Column({ type: 'varchar', length: 12, unique: true })
  code!: string;

  @Column({ type: 'varchar', length: 20, default: ReservationStatus.PENDING })
  status!: ReservationStatus;

  /** Fechas `YYYY-MM-DD`: el driver de PostgreSQL devuelve las columnas `date` como texto. */
  @Column({ name: 'check_in', type: 'date' })
  checkIn!: string;

  @Column({ name: 'check_out', type: 'date' })
  checkOut!: string;

  @Column({ type: 'int' })
  guests!: number;

  @Column({ type: 'int' })
  nights!: number;

  /** Tarifa del tipo al momento de reservar: un cambio posterior de precio no altera la reserva. */
  @Column({ name: 'price_per_night', type: 'int' })
  pricePerNight!: number;

  @Column({ name: 'base_amount', type: 'int' })
  baseAmount!: number;

  @Column({ name: 'surcharge_amount', type: 'int' })
  surchargeAmount!: number;

  @Column({ name: 'total_amount', type: 'int' })
  totalAmount!: number;

  @Column({ name: 'cancellation_fee', type: 'int', default: 0 })
  cancellationFee!: number;

  @Column({ name: 'room_id', type: 'uuid' })
  roomId!: string;

  @ManyToOne(() => Room, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'room_id' })
  room?: Relation<Room>;

  @Column({ name: 'guest_id', type: 'uuid' })
  guestId!: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'guest_id' })
  guest?: Relation<User>;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
