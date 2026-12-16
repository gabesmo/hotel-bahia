import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { isExclusionViolation, isUniqueViolation, rethrowDbError } from './db-errors.js';

const messages = { unique: 'duplicado', foreignKey: 'referenciado' };

describe('rethrowDbError', () => {
  it('traduce 23505 a 409', () => {
    expect(() => rethrowDbError({ code: '23505' }, messages)).toThrow(new ConflictException('duplicado'));
  });

  it('traduce 23503 y 23001 (RESTRICT) a 409', () => {
    expect(() => rethrowDbError({ code: '23503' }, messages)).toThrow(new ConflictException('referenciado'));
    expect(() => rethrowDbError({ code: '23001' }, messages)).toThrow(new ConflictException('referenciado'));
  });

  it('traduce 23P01 (exclusión) a 409 y lo detecta', () => {
    expect(() => rethrowDbError({ code: '23P01' }, { exclusion: 'solapada' })).toThrow(new ConflictException('solapada'));
    expect(isExclusionViolation({ driverError: { code: '23P01' } })).toBe(true);
    expect(isExclusionViolation({ code: '23505' })).toBe(false);
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
  });

  it('encuentra el código dentro de driverError o cause', () => {
    expect(() => rethrowDbError({ driverError: { code: '23505' } }, messages)).toThrow(ConflictException);
    expect(() => rethrowDbError({ cause: { code: '23505' } }, messages)).toThrow(ConflictException);
  });

  it('relanza el error original si no hay mensaje para ese código o no es de PG', () => {
    const other = new Error('otro');
    expect(() => rethrowDbError(other, messages)).toThrow(other);
    expect(() => rethrowDbError({ code: '23505' }, {})).toThrow();
    expect(() => rethrowDbError({ code: '23503' }, { unique: 'x' })).toThrow();
    expect(() => rethrowDbError(null, messages)).toThrow();
  });
});
