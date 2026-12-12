import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { JwtAuthGuard, RolesGuard, signAuthJwt } from '../src/auth.js';

describe('Slice 6: Server-Side JWT & RBAC Enforcement', () => {
  it('rejects unauthenticated requests and enforces ADMIN/GUIDE/TOURIST boundaries', () => {
    const jwtGuard = new JwtAuthGuard();
    const reflector = { getAllAndOverride: () => ['ADMIN'] } as unknown as Reflector;
    const rolesGuard = new RolesGuard(reflector);

    const noAuthCtx: any = {
      switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
    };
    expect(() => jwtGuard.canActivate(noAuthCtx)).toThrow(UnauthorizedException);

    const touristToken = signAuthJwt({
      id: DEMO_IDS.users.touristAnanya,
      email: 'tourist@keralatours.demo',
      fullName: 'Ananya Nair',
      role: 'TOURIST',
    });
    const touristReq: any = { headers: { authorization: `Bearer ${touristToken}` } };
    const touristCtx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => touristReq }),
    };
    expect(jwtGuard.canActivate(touristCtx)).toBe(true);
    expect(() => rolesGuard.canActivate(touristCtx)).toThrow(ForbiddenException);

    const adminToken = signAuthJwt({
      id: DEMO_IDS.users.adminPriya,
      email: 'admin@keralatours.demo',
      fullName: 'Priya Varma',
      role: 'ADMIN',
    });
    const adminReq: any = { headers: { authorization: `Bearer ${adminToken}` } };
    const adminCtx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => adminReq }),
    };
    expect(jwtGuard.canActivate(adminCtx)).toBe(true);
    expect(rolesGuard.canActivate(adminCtx)).toBe(true);
  });
});
