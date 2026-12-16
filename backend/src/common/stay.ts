import { BadRequestException } from '@nestjs/common';

/**
 * Fechas de estadía y tarifas (RF-02 / RF-03).
 *
 * Las fechas viajan como texto `YYYY-MM-DD` (día del hotel, sin hora). Una estadía cubre las
 * noches desde `checkIn` (incluida) hasta `checkOut` (excluida): dos reservas que se tocan en el
 * mismo día (una sale y otra llega) no se solapan.
 */

const DAY_MS = 86_400_000;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** El hotel está en Colombia: UTC−5 todo el año (sin horario de verano). */
const HOTEL_UTC_OFFSET_HOURS = -5;
/** Hora de llegada: el plazo de cancelación gratuita se cuenta desde aquí. */
export const CHECK_IN_HOUR = 15;
export const FREE_CANCELLATION_HOURS = 48;
export const MAX_NIGHTS = 30;
export const MAX_DAYS_IN_ADVANCE = 730;

/**
 * Temporada alta (mes-día, ambos incluidos): vacaciones de fin y mitad de año en Colombia.
 * Cada noche que cae en temporada alta lleva un recargo sobre la tarifa.
 */
export const HIGH_SEASONS = [
  { from: '12-15', to: '01-15' },
  { from: '06-15', to: '07-31' },
] as const;
export const HIGH_SEASON_SURCHARGE = 0.2;

/** Convierte `YYYY-MM-DD` a milisegundos UTC; `null` si no es una fecha real (p. ej. 2027-02-30). */
export function parseDate(value: string): number | null {
  if (!ISO_DATE.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(ms) || formatDate(ms) !== value ? null : ms;
}

export function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return formatDate(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}

/** Fecha de hoy en el hotel (no en el servidor, que puede estar en UTC). */
export function hotelToday(now: Date = new Date()): string {
  return formatDate(now.getTime() + HOTEL_UTC_OFFSET_HOURS * 3_600_000);
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / DAY_MS);
}

/** Valida un rango de estadía y devuelve el número de noches; lanza 400 con un mensaje claro. */
export function validateStay(checkIn: string, checkOut: string, now: Date = new Date()): number {
  const start = parseDate(checkIn);
  const end = parseDate(checkOut);
  if (start === null || end === null) throw new BadRequestException('Las fechas deben tener el formato AAAA-MM-DD y existir');
  if (end <= start) throw new BadRequestException('La fecha de salida debe ser posterior a la de llegada');

  const today = hotelToday(now);
  if (checkIn < today) throw new BadRequestException('La fecha de llegada no puede estar en el pasado');
  if (nightsBetween(today, checkIn) > MAX_DAYS_IN_ADVANCE) {
    throw new BadRequestException(`Solo se puede reservar con hasta ${MAX_DAYS_IN_ADVANCE} días de anticipación`);
  }
  const nights = nightsBetween(checkIn, checkOut);
  if (nights > MAX_NIGHTS) throw new BadRequestException(`La estadía máxima es de ${MAX_NIGHTS} noches`);
  return nights;
}

export function isHighSeason(date: string): boolean {
  const md = date.slice(5);
  return HIGH_SEASONS.some(({ from, to }) => (from <= to ? md >= from && md <= to : md >= from || md <= to));
}

/** Tarifa de una noche: la del tipo más el recargo si la noche es de temporada alta. */
export function nightRate(pricePerNight: number, date: string): number {
  return pricePerNight + (isHighSeason(date) ? Math.round(pricePerNight * HIGH_SEASON_SURCHARGE) : 0);
}

export interface Quote {
  nights: number;
  highSeasonNights: number;
  baseAmount: number;
  surchargeAmount: number;
  totalAmount: number;
}

/** Total = noches × tarifa + recargo de temporada alta en las noches que corresponda. */
export function quoteStay(pricePerNight: number, checkIn: string, checkOut: string): Quote {
  const nights = nightsBetween(checkIn, checkOut);
  let totalAmount = 0;
  let highSeasonNights = 0;
  for (let i = 0; i < nights; i++) {
    const date = addDays(checkIn, i);
    if (isHighSeason(date)) highSeasonNights++;
    totalAmount += nightRate(pricePerNight, date);
  }
  const baseAmount = nights * pricePerNight;
  return { nights, highSeasonNights, baseAmount, surchargeAmount: totalAmount - baseAmount, totalAmount };
}

/** Momento hasta el que se puede cancelar sin cargo: 48 h antes de la hora de llegada. */
export function freeCancellationDeadline(checkIn: string): Date {
  const arrival = Date.parse(`${checkIn}T00:00:00Z`) + (CHECK_IN_HOUR - HOTEL_UTC_OFFSET_HOURS) * 3_600_000;
  return new Date(arrival - FREE_CANCELLATION_HOURS * 3_600_000);
}

/** Sin cargo hasta 48 h antes; después se cobra la primera noche. */
export function cancellationFee(pricePerNight: number, checkIn: string, now: Date = new Date()): number {
  return now.getTime() <= freeCancellationDeadline(checkIn).getTime() ? 0 : nightRate(pricePerNight, checkIn);
}
