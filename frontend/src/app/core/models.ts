export type Role = 'GUEST' | 'RECEPTIONIST' | 'ADMIN';
export type RoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'CLEANING' | 'MAINTENANCE';

export const ROOM_STATUS_LABEL: Record<RoomStatus, string> = {
  AVAILABLE: 'Disponible',
  OCCUPIED: 'Ocupada',
  CLEANING: 'En limpieza',
  MAINTENANCE: 'En mantenimiento',
};

export const ROLE_LABEL: Record<Role, string> = {
  GUEST: 'Huésped',
  RECEPTIONIST: 'Recepcionista',
  ADMIN: 'Administrador',
};

export interface RoomType {
  id: string;
  name: string;
  description: string;
  capacity: number;
  pricePerNight: number;
  amenities: string[];
  images: string[];
}

export type RoomTypeInput = Omit<RoomType, 'id'>;

export interface Room {
  id: string;
  number: string;
  floor: number;
  status: RoomStatus;
  typeId: string;
  type?: RoomType;
}

export interface RoomInput {
  number: string;
  floor: number;
  typeId: string;
  status?: RoomStatus;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface Session {
  accessToken: string;
  user: AuthUser;
}

export interface CatalogFilters {
  guests?: number | null;
  type?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  checkIn?: string | null;
  checkOut?: string | null;
}

export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED';

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  CHECKED_IN: 'En curso',
  COMPLETED: 'Finalizada',
  CANCELLED: 'Cancelada',
};

/** Siguiente estado que puede aplicar recepción, con el texto del botón. */
export const NEXT_RESERVATION_STEP: Partial<Record<ReservationStatus, { status: ReservationStatus; label: string }>> = {
  PENDING: { status: 'CONFIRMED', label: 'Confirmar' },
  CONFIRMED: { status: 'CHECKED_IN', label: 'Check-in' },
  CHECKED_IN: { status: 'COMPLETED', label: 'Check-out' },
};

export const CANCELLABLE_STATUSES: ReservationStatus[] = ['PENDING', 'CONFIRMED'];

export interface Quote {
  nights: number;
  highSeasonNights: number;
  baseAmount: number;
  surchargeAmount: number;
  totalAmount: number;
}

export interface TypeAvailability extends RoomType {
  availableRooms: number;
  quote: Quote;
}

export interface AvailabilityResult {
  checkIn: string;
  checkOut: string;
  types: TypeAvailability[];
}

export interface Reservation {
  id: string;
  code: string;
  status: ReservationStatus;
  checkIn: string;
  checkOut: string;
  guests: number;
  nights: number;
  pricePerNight: number;
  baseAmount: number;
  surchargeAmount: number;
  totalAmount: number;
  cancellationFee: number;
  roomId: string;
  room?: Room;
  guest?: { id: string; name: string; email: string };
  freeCancellationUntil: string;
  cancelledAt: string | null;
  createdAt: string;
}

export interface NewReservation {
  roomTypeId?: string;
  roomId?: string;
  checkIn: string;
  checkOut: string;
  guests: number;
}

export interface CalendarReservation {
  id: string;
  code: string;
  status: ReservationStatus;
  roomId: string;
  checkIn: string;
  checkOut: string;
  guestName: string;
}

export interface CalendarData {
  month: string;
  from: string;
  to: string;
  rooms: Room[];
  reservations: CalendarReservation[];
}

export type SupplyKind = 'AMENITY' | 'MINIBAR';

export const SUPPLY_KIND_LABEL: Record<SupplyKind, string> = { AMENITY: 'Dotación', MINIBAR: 'Minibar' };

export interface SupplyItem {
  id: string;
  name: string;
  kind: SupplyKind;
  unitPrice: number;
  lowStockThreshold: number;
  defaultQuantity: number;
}

export type SupplyItemInput = Omit<SupplyItem, 'id'>;

export interface RoomStockLine {
  itemId: string;
  name: string;
  kind: SupplyKind;
  unitPrice: number;
  lowStockThreshold: number;
  quantity: number;
  low: boolean;
}

export interface LowStockAlert {
  roomId: string;
  roomNumber: string;
  itemId: string;
  itemName: string;
  quantity: number;
  lowStockThreshold: number;
}

export interface AccountLine {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface AccountRoomChange {
  fromRoom: string;
  toRoom: string;
  reason: string | null;
  changedAt: string;
}

/** RF-06: cuenta de la estadía (hospedaje + consumos). */
export interface Account {
  reservation: Reservation;
  lines: AccountLine[];
  lodgingAmount: number;
  chargesAmount: number;
  total: number;
  roomChanges: AccountRoomChange[];
  issuedAt: string;
}

// --- Panel administrativo (RF-07)
export interface OccupancyDay {
  date: string;
  occupied: number;
  rooms: number;
  rate: number;
}

export interface OccupancyReport {
  month: string;
  rooms: number;
  days: OccupancyDay[];
  averageRate: number;
}

export interface RevenueMonth {
  month: string;
  lodging: number;
  cancellationFees: number;
  charges: number;
  total: number;
}

export interface RevenueReport {
  year: number;
  months: RevenueMonth[];
  total: number;
}

export interface StatusReport {
  month: string;
  total: number;
  byStatus: { status: ReservationStatus; count: number }[];
}

/** Fecha de hoy en el hotel (Colombia, UTC−5) como AAAA-MM-DD. */
export function hotelToday(now: Date = new Date()): string {
  return new Date(now.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export interface VersionInfo {
  version: string;
  commit: string;
}

/** Mensaje legible a partir de un error HTTP de la API (Nest devuelve string o string[]). */
export function apiErrorMessage(error: unknown, fallback = 'Ocurrió un error inesperado'): string {
  const body = (error as { error?: { message?: unknown } } | null)?.error;
  const message = body?.message;
  if (Array.isArray(message)) return message.join('. ');
  if (typeof message === 'string' && message) return message;
  if ((error as { status?: number } | null)?.status === 0) return 'No se pudo conectar con el servidor';
  return fallback;
}
