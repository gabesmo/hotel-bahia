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
