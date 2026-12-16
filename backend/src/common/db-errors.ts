import { ConflictException } from '@nestjs/common';

const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';
// ON DELETE RESTRICT se reporta con 23001; NO ACTION / inserciones, con 23503.
const PG_RESTRICT_VIOLATION = '23001';
// Restricción EXCLUDE (p. ej. dos reservas activas de la misma habitación con noches en común).
const PG_EXCLUSION_VIOLATION = '23P01';

export function pgCode(error: unknown): string | undefined {
  let current: any = error;
  // TypeORM envuelve el error del driver en `driverError`.
  for (let i = 0; i < 3 && current; i++) {
    if (typeof current.code === 'string') return current.code;
    current = current.driverError ?? current.cause;
  }
  return undefined;
}

/** Traduce violaciones de restricciones de PostgreSQL a 409; relanza el resto. */
export function rethrowDbError(error: unknown, messages: { unique?: string; foreignKey?: string; exclusion?: string }): never {
  const code = pgCode(error);
  if (code === PG_UNIQUE_VIOLATION && messages.unique) throw new ConflictException(messages.unique);
  if ((code === PG_FOREIGN_KEY_VIOLATION || code === PG_RESTRICT_VIOLATION) && messages.foreignKey) throw new ConflictException(messages.foreignKey);
  if (code === PG_EXCLUSION_VIOLATION && messages.exclusion) throw new ConflictException(messages.exclusion);
  throw error;
}

export const isExclusionViolation = (error: unknown) => pgCode(error) === PG_EXCLUSION_VIOLATION;
export const isUniqueViolation = (error: unknown) => pgCode(error) === PG_UNIQUE_VIOLATION;
