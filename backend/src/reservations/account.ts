import { ReservationStatus } from '../common/enums.js';

/** Datos mínimos de la reserva que necesita la cuenta. */
export interface AccountReservation {
  id: string;
  code: string;
  status: ReservationStatus;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  pricePerNight: number;
  baseAmount: number;
  surchargeAmount: number;
  totalAmount: number;
  cancellationFee: number;
  room?: { number: string; type?: { name: string } };
  guest?: { name: string; email: string };
}

export interface AccountCharge {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  createdAt: Date | string;
}

export interface AccountRoomChange {
  fromRoom: string;
  toRoom: string;
  reason: string | null;
  changedAt: Date | string;
}

export interface AccountLine {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface Account {
  reservation: AccountReservation;
  lines: AccountLine[];
  /** Hospedaje: noches × tarifa + recargo de temporada alta (o la penalidad si se canceló). */
  lodgingAmount: number;
  chargesAmount: number;
  total: number;
  roomChanges: AccountRoomChange[];
  issuedAt: string;
}

/**
 * RF-06: cuenta de la estadía = hospedaje + consumos.
 * Si la reserva se canceló, el hospedaje se reemplaza por la penalidad de cancelación (0 si fue a tiempo).
 */
export function buildAccount(
  reservation: AccountReservation,
  charges: AccountCharge[],
  roomChanges: AccountRoomChange[] = [],
  now: Date = new Date(),
): Account {
  const lines: AccountLine[] = [];
  let lodgingAmount: number;

  if (reservation.status === ReservationStatus.CANCELLED) {
    lodgingAmount = reservation.cancellationFee;
    lines.push({
      description: lodgingAmount > 0 ? 'Penalidad por cancelación (primera noche)' : 'Cancelación sin cargo',
      quantity: 1,
      unitPrice: lodgingAmount,
      amount: lodgingAmount,
    });
  } else {
    lodgingAmount = reservation.totalAmount;
    const room = reservation.room ? ` · ${reservation.room.type?.name ?? ''} ${reservation.room.number}`.trimEnd() : '';
    lines.push({
      description: `Hospedaje${room} (${reservation.checkIn} a ${reservation.checkOut})`,
      quantity: reservation.nights,
      unitPrice: reservation.pricePerNight,
      amount: reservation.baseAmount,
    });
    if (reservation.surchargeAmount > 0) {
      lines.push({
        description: 'Recargo de temporada alta (20 %)',
        quantity: 1,
        unitPrice: reservation.surchargeAmount,
        amount: reservation.surchargeAmount,
      });
    }
  }

  for (const charge of charges) {
    lines.push({
      description: charge.description,
      quantity: charge.quantity,
      unitPrice: charge.unitPrice,
      amount: charge.amount,
    });
  }
  const chargesAmount = charges.reduce((sum, c) => sum + c.amount, 0);

  return {
    reservation,
    lines,
    lodgingAmount,
    chargesAmount,
    total: lodgingAmount + chargesAmount,
    roomChanges,
    issuedAt: now.toISOString(),
  };
}

/** $ 1.234.567 (pesos colombianos, sin decimales). */
export function formatCop(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}$ ${Math.abs(Math.round(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
