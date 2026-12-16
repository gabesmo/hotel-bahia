import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { SupplyKind } from '../common/enums.js';

/** Producto de la dotación (toallas, kits) o del minibar. */
@Entity('supply_items')
export class SupplyItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 60, unique: true })
  name!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: SupplyKind;

  /** Precio en pesos; solo se cobra en los productos del minibar. */
  @Column({ name: 'unit_price', type: 'int', default: 0 })
  unitPrice!: number;

  /** Alerta de existencias bajas cuando la cantidad de una habitación llega a este valor o menos. */
  @Column({ name: 'low_stock_threshold', type: 'int', default: 0 })
  lowStockThreshold!: number;

  /** Cantidad con la que se dota cada habitación nueva. */
  @Column({ name: 'default_quantity', type: 'int', default: 0 })
  defaultQuantity!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
