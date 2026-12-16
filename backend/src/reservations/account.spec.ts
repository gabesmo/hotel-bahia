import { describe, expect, it } from 'vitest';
import { ReservationStatus } from '../common/enums.js';
import { type AccountReservation, buildAccount, formatCop } from './account.js';
import { renderAccountPdf } from './account-pdf.js';

const reservation: AccountReservation = {
  id: 'r1',
  code: 'HB-ABC234',
  status: ReservationStatus.CHECKED_IN,
  checkIn: '2027-12-14',
  checkOut: '2027-12-17',
  nights: 3,
  guests: 2,
  pricePerNight: 100_000,
  baseAmount: 300_000,
  surchargeAmount: 40_000,
  totalAmount: 340_000,
  cancellationFee: 0,
  room: { number: '101', type: { name: 'Doble' } },
  guest: { name: 'Ana Pérez', email: 'ana@correo.co' },
};
const NOW = new Date('2027-12-16T15:00:00Z');

describe('buildAccount', () => {
  it('hospedaje + recargo + consumos', () => {
    const account = buildAccount(
      reservation,
      [{ id: 'c1', description: 'Minibar: Agua', quantity: 2, unitPrice: 6_000, amount: 12_000, createdAt: NOW }],
      [],
      NOW,
    );
    expect(account.lines.map((l) => [l.description, l.quantity, l.amount])).toEqual([
      ['Hospedaje · Doble 101 (2027-12-14 a 2027-12-17)', 3, 300_000],
      ['Recargo de temporada alta (20 %)', 1, 40_000],
      ['Minibar: Agua', 2, 12_000],
    ]);
    expect(account).toMatchObject({ lodgingAmount: 340_000, chargesAmount: 12_000, total: 352_000, issuedAt: NOW.toISOString() });
  });

  it('sin recargo no agrega esa línea', () => {
    const account = buildAccount({ ...reservation, surchargeAmount: 0, totalAmount: 300_000, room: undefined }, []);
    expect(account.lines).toHaveLength(1);
    expect(account.lines[0].description).toBe('Hospedaje (2027-12-14 a 2027-12-17)');
    expect(account.total).toBe(300_000);
  });

  it('una reserva cancelada solo cobra la penalidad (o nada si fue a tiempo)', () => {
    const late = buildAccount({ ...reservation, status: ReservationStatus.CANCELLED, cancellationFee: 120_000 }, []);
    expect(late.lines).toEqual([{ description: 'Penalidad por cancelación (primera noche)', quantity: 1, unitPrice: 120_000, amount: 120_000 }]);
    expect(late.total).toBe(120_000);
    const onTime = buildAccount({ ...reservation, status: ReservationStatus.CANCELLED }, []);
    expect(onTime.lines[0].description).toBe('Cancelación sin cargo');
    expect(onTime.total).toBe(0);
  });
});

describe('formatCop', () => {
  it('usa punto de miles y signo de pesos', () => {
    expect(formatCop(0)).toBe('$ 0');
    expect(formatCop(1_234_567)).toBe('$ 1.234.567');
    expect(formatCop(-6_000)).toBe('-$ 6.000');
  });
});

describe('renderAccountPdf', () => {
  it('genera un PDF válido, también con muchas líneas y cambios de habitación', async () => {
    const charges = Array.from({ length: 40 }, (_, i) => ({
      id: `c${i}`, description: `Minibar: producto ${i}`, quantity: 1, unitPrice: 5_000, amount: 5_000, createdAt: NOW,
    }));
    const account = buildAccount(reservation, charges, [{ fromRoom: '101', toRoom: '102', reason: 'Aire dañado', changedAt: NOW }], NOW);
    const pdf = await renderAccountPdf(account);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1500);
    // Con 40 consumos la tabla ocupa más de una página.
    expect((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
  });

  it('funciona sin huésped ni habitación cargados', async () => {
    const pdf = await renderAccountPdf(buildAccount({ ...reservation, guest: undefined, room: undefined, nights: 1, guests: 1 }, [], [{ fromRoom: '1', toRoom: '2', reason: null, changedAt: NOW }]));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
