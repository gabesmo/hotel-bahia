import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { ReservationStatus } from '../common/enums.js';
import { ISO_DATE } from '../common/stay.js';

const DATE_MESSAGE = 'debe tener el formato AAAA-MM-DD';

export class StayQuery {
  @Matches(ISO_DATE, { message: `checkIn ${DATE_MESSAGE}` })
  checkIn!: string;

  @Matches(ISO_DATE, { message: `checkOut ${DATE_MESSAGE}` })
  checkOut!: string;
}

/** RF-02: disponibilidad pública por rango de fechas (y huéspedes, opcional). */
export class AvailabilityQuery extends StayQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  guests?: number;
}

/** RF-02: habitaciones libres para recepción, opcionalmente de un tipo. */
export class FreeRoomsQuery extends StayQuery {
  @IsOptional()
  @IsUUID()
  roomTypeId?: string;
}

export class CalendarQuery {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month debe tener el formato AAAA-MM' })
  month!: string;
}

/**
 * RF-03: se reserva un tipo de habitación (el sistema asigna una habitación libre) o una
 * habitación concreta. Debe venir exactamente uno de los dos.
 */
export class CreateReservationDto extends StayQuery {
  @ValidateIf((dto: CreateReservationDto) => dto.roomId === undefined)
  @IsUUID(undefined, { message: 'Indica roomTypeId o roomId' })
  roomTypeId?: string;

  @ValidateIf((dto: CreateReservationDto) => dto.roomTypeId === undefined)
  @IsUUID(undefined, { message: 'Indica roomTypeId o roomId' })
  roomId?: string;

  @IsInt()
  @Min(1)
  @Max(20)
  guests!: number;
}

export class ListReservationsQuery {
  @IsOptional()
  @IsEnum(ReservationStatus)
  status?: ReservationStatus;

  /** Reservas con al menos una noche entre `from` (incluida) y `to` (excluida). */
  @IsOptional()
  @Matches(ISO_DATE, { message: `from ${DATE_MESSAGE}` })
  from?: string;

  @IsOptional()
  @Matches(ISO_DATE, { message: `to ${DATE_MESSAGE}` })
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  code?: string;
}

/** Transiciones de recepción. La cancelación tiene su propia ruta (calcula el cargo). */
export class UpdateReservationStatusDto {
  @IsEnum([ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN, ReservationStatus.COMPLETED], {
    message: 'status debe ser CONFIRMED, CHECKED_IN o COMPLETED',
  })
  status!: ReservationStatus;
}

export class ChangeRoomDto {
  @IsUUID('4', { message: 'roomId debe ser un UUID' })
  roomId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class AddChargeDto {
  @IsUUID('4', { message: 'itemId debe ser un UUID' })
  itemId!: string;

  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;
}
