import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Room } from '../rooms/room.entity.js';

@Entity('room_types')
export class RoomType {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 80, unique: true })
  name!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ type: 'int' })
  capacity!: number;

  /** Tarifa por noche en pesos colombianos (entero, sin decimales). */
  @Column({ name: 'price_per_night', type: 'int' })
  pricePerNight!: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  amenities!: string[];

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  images!: string[];

  @OneToMany(() => Room, (room) => room.type)
  rooms?: Relation<Room>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
