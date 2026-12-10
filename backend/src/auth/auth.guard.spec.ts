import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../common/enums.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './auth.decorators.js';
import { AuthGuard } from './auth.guard.js';

function setup(opts: { meta?: Record<string, unknown>; header?: string; payload?: unknown; verifyFails?: boolean }) {
  const jwt = {
    verifyAsync: opts.verifyFails ? vi.fn().mockRejectedValue(new Error('bad')) : vi.fn().mockResolvedValue(opts.payload),
  } as unknown as JwtService;
  const reflector = { getAllAndOverride: vi.fn((key: string) => opts.meta?.[key]) } as unknown as Reflector;
  const request: any = { headers: { authorization: opts.header } };
  const ctx = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { guard: new AuthGuard(jwt, reflector), ctx, request };
}

describe('AuthGuard', () => {
  it('deja pasar las rutas públicas sin token', async () => {
    const { guard, ctx } = setup({ meta: { [IS_PUBLIC_KEY]: true } });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('exige un token Bearer', async () => {
    await expect(setup({}).guard.canActivate(setup({}).ctx)).rejects.toThrow(UnauthorizedException);
    const s = setup({ header: 'Basic abc' });
    await expect(s.guard.canActivate(s.ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rechaza tokens que no verifican', async () => {
    const s = setup({ header: 'Bearer x', verifyFails: true });
    await expect(s.guard.canActivate(s.ctx)).rejects.toThrow(/inválido o expirado/);
  });

  it('rechaza payloads sin sub o con un rol desconocido', async () => {
    for (const payload of [{ role: Role.ADMIN }, { sub: '1' }, { sub: '1', role: 'ROOT' }]) {
      const s = setup({ header: 'Bearer x', payload });
      await expect(s.guard.canActivate(s.ctx)).rejects.toThrow(UnauthorizedException);
    }
  });

  it('adjunta el usuario y permite cuando no hay restricción de rol', async () => {
    const s = setup({ header: 'Bearer x', payload: { sub: 'u1', role: Role.GUEST } });
    await expect(s.guard.canActivate(s.ctx)).resolves.toBe(true);
    expect(s.request.user).toEqual({ id: 'u1', role: Role.GUEST });
  });

  it('aplica @Roles: permite el rol correcto y prohíbe el resto', async () => {
    const meta = { [ROLES_KEY]: [Role.ADMIN] };
    const ok = setup({ meta, header: 'Bearer x', payload: { sub: 'u', role: Role.ADMIN } });
    await expect(ok.guard.canActivate(ok.ctx)).resolves.toBe(true);
    const no = setup({ meta, header: 'Bearer x', payload: { sub: 'u', role: Role.RECEPTIONIST } });
    await expect(no.guard.canActivate(no.ctx)).rejects.toThrow(ForbiddenException);
  });
});
