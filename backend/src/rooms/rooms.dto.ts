import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { RoomStatus } from '../common/enums.js';

export class CreateRoomDto {
  @IsString()
  @Matches(/^[A-Za-z0-9-]{1,10}$/, { message: 'number debe ser alfanumérico (máx. 10)' })
  number!: string;

  @IsInt()
  @Min(0)
  @Max(100)
  floor!: number;

  @IsUUID()
  typeId!: string;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;
}

export class UpdateRoomDto {
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9-]{1,10}$/, { message: 'number debe ser alfanumérico (máx. 10)' })
  number?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  floor?: number;

  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;
}

export class UpdateRoomStatusDto {
  @IsEnum(RoomStatus)
  status!: RoomStatus;
}

export class ListRoomsQuery {
  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;

  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  floor?: number;
}
