import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  cancellationFee,
  freeCancellationDeadline,
  hotelToday,
  isHighSeason,
  nightsBetween,
  parseDate,
  quoteStay,
  validateStay,
} from './stay.js';

// 2027-03-10 12:00 en Colombia (17:00 UTC).
const NOW = new Date('2027-03-10T17:00:00Z');

describe('fechas de estadía', () => {
  it('parseDate acepta solo fechas reales en formato AAAA-MM-DD', () => {
    expect(parseDate('2027-02-28')).toBe(Date.parse('2027-02-28T00:00:00Z'));
    expect(parseDate('2027-02-30')).toBeNull();
    expect(parseDate('2027-2-3')).toBeNull();
    expect(parseDate('mañana')).toBeNull();
  });

  it('addDays y nightsBetween cruzan meses y años', () => {
    expect(addDays('2027-12-30', 3)).toBe('2028-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(nightsBetween('2027-12-30', '2028-01-02')).toBe(3);
  });

  it('hotelToday usa la hora de Colombia, no la del servidor', () => {
    // 03:00 UTC del 11 de marzo todavía es 10 de marzo en Colombia.
    expect(hotelToday(new Date('2027-03-11T03:00:00Z'))).toBe('2027-03-10');
    expect(hotelToday(new Date('2027-03-11T05:00:00Z'))).toBe('2027-03-11');
  });
});

describe('validateStay', () => {
  const invalid = (checkIn: string, checkOut: string, message: RegExp) =>
    expect(() => validateStay(checkIn, checkOut, NOW)).toThrow(expect.objectContaining({ message: expect.stringMatching(message) }));

  it('devuelve las noches de un rango válido, incluso llegando hoy', () => {
    expect(validateStay('2027-03-10', '2027-03-12', NOW)).toBe(2);
  });

  it('rechaza fechas inexistentes, invertidas, pasadas, muy lejanas o estadías largas', () => {
    expect(() => validateStay('2027-02-30', '2027-03-02', NOW)).toThrow(BadRequestException);
    invalid('2027-02-30', '2027-03-02', /formato/);
    invalid('2027-03-12', '2027-03-12', /posterior/);
    invalid('2027-03-12', '2027-03-11', /posterior/);
    invalid('2027-03-09', '2027-03-11', /pasado/);
    invalid('2029-03-12', '2029-03-13', /anticipación/);
    invalid('2027-04-01', '2027-05-02', /máxima/);
  });
});

describe('temporada alta y precio', () => {
  it('reconoce los dos periodos, incluido el que cruza el año', () => {
    expect(isHighSeason('2027-12-15')).toBe(true);
    expect(isHighSeason('2028-01-15')).toBe(true);
    expect(isHighSeason('2028-01-16')).toBe(false);
    expect(isHighSeason('2027-12-14')).toBe(false);
    expect(isHighSeason('2027-06-15')).toBe(true);
    expect(isHighSeason('2027-07-31')).toBe(true);
    expect(isHighSeason('2027-08-01')).toBe(false);
  });

  it('total = noches × tarifa, con recargo del 20 % solo en las noches de temporada alta', () => {
    // Noches 13 y 14 de junio normales; 15 y 16 de temporada alta.
    expect(quoteStay(100_000, '2027-06-13', '2027-06-17')).toEqual({
      nights: 4,
      highSeasonNights: 2,
      baseAmount: 400_000,
      surchargeAmount: 40_000,
      totalAmount: 440_000,
    });
    expect(quoteStay(100_000, '2027-03-01', '2027-03-03').surchargeAmount).toBe(0);
  });
});

describe('cancelación', () => {
  it('el plazo gratuito vence 48 h antes de las 15:00 del día de llegada (hora de Colombia)', () => {
    expect(freeCancellationDeadline('2027-03-20').toISOString()).toBe('2027-03-18T20:00:00.000Z');
  });

  it('sin cargo hasta el plazo; después, la primera noche (con recargo si aplica)', () => {
    expect(cancellationFee(100_000, '2027-03-20', new Date('2027-03-18T20:00:00Z'))).toBe(0);
    expect(cancellationFee(100_000, '2027-03-20', new Date('2027-03-18T20:00:01Z'))).toBe(100_000);
    expect(cancellationFee(100_000, '2027-12-20', new Date('2027-12-19T00:00:00Z'))).toBe(120_000);
  });
});
