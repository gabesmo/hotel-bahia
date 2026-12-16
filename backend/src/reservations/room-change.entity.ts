import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Room } from '../rooms/room.entity.js';

/** Historial de cambios de habitación de una reserva (RF-06). */
@Entity('room_changes')
export class RoomChange {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'reservation_id', type: 'uuid' })
  reservationId!: string;

  @Column({ name: 'from_room_id', type: 'uuid' })
  fromRoomId!: string;

  @Column({ name: 'to_room_id', type: 'uuid' })
  toRoomId!: string;

  @ManyToOne(() => Room)
  @JoinColumn({ name: 'from_room_id' })
  fromRoom?: Relation<Room>;

  @ManyToOne(() => Room)
  @JoinColumn({ name: 'to_room_id' })
  toRoom?: Relation<Room>;

  @Column({ type: 'varchar', length: 200, nullable: true })
  reason!: string | null;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy!: string | null;

  @CreateDateColumn({ name: 'changed_at', type: 'timestamptz' })
  changedAt!: Date;
}
