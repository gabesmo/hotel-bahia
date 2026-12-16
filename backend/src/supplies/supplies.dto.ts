import { IsEnum, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { SupplyKind } from '../common/enums.js';

export class CreateSupplyItemDto {
  @IsString()
  @Length(2, 60)
  name!: string;

  @IsEnum(SupplyKind)
  kind!: SupplyKind;

  @IsInt()
  @Min(0)
  @Max(10_000_000)
  unitPrice!: number;

  @IsInt()
  @Min(0)
  @Max(1000)
  lowStockThreshold!: number;

  @IsInt()
  @Min(0)
  @Max(1000)
  defaultQuantity!: number;
}

export class UpdateSupplyItemDto {
  @IsOptional()
  @IsString()
  @Length(2, 60)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  unitPrice?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  lowStockThreshold?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  defaultQuantity?: number;
}

export class SetStockDto {
  @IsInt()
  @Min(0)
  @Max(1000)
  quantity!: number;
}
