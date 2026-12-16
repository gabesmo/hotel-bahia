export enum Role {
  GUEST = 'GUEST',
  RECEPTIONIST = 'RECEPTIONIST',
  ADMIN = 'ADMIN',
}

export enum RoomStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  CLEANING = 'CLEANING',
  MAINTENANCE = 'MAINTENANCE',
}

/** RF-03: Pendiente, Confirmada, En curso, Finalizada y Cancelada. */
export enum ReservationStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  CHECKED_IN = 'CHECKED_IN',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

/** Estados que ocupan la habitación: bloquean otras reservas en las mismas fechas. */
export const ACTIVE_RESERVATION_STATUSES = [
  ReservationStatus.PENDING,
  ReservationStatus.CONFIRMED,
  ReservationStatus.CHECKED_IN,
] as const;

/** RF-05: dotación de la habitación (no se cobra) y productos del minibar (se cargan a la cuenta). */
export enum SupplyKind {
  AMENITY = 'AMENITY',
  MINIBAR = 'MINIBAR',
}
