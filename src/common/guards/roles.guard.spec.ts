import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../Enums/user.enum';
import { RolesGuard } from './roles.guard';

function contextFor(user: { id: number; role: UserRole } | undefined) {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ user, method: 'GET', url: '/users' }),
    }),
  } as unknown as ExecutionContext;
}

function guardRequiring(roles: UserRole[] | undefined) {
  const reflector = {
    getAllAndOverride: jest.fn(() => roles),
  } as unknown as Reflector;
  return new RolesGuard(reflector);
}

describe('RolesGuard', () => {
  const admin = { id: 1, role: UserRole.ADMIN };
  const sales = { id: 2, role: UserRole.SALES };

  it('lets an admin through an admin-only route', () => {
    expect(
      guardRequiring([UserRole.ADMIN]).canActivate(contextFor(admin)),
    ).toBe(true);
  });

  it('refuses Sales on an admin-only route with 403 FORBIDDEN', () => {
    const guard = guardRequiring([UserRole.ADMIN]);
    expect(() => guard.canActivate(contextFor(sales))).toThrow(
      ForbiddenException,
    );
    try {
      guard.canActivate(contextFor(sales));
    } catch (e) {
      expect((e as ForbiddenException).getResponse()).toMatchObject({
        code: 'FORBIDDEN',
      });
    }
  });

  it('lets both roles through a route open to both', () => {
    const guard = guardRequiring([UserRole.ADMIN, UserRole.SALES]);
    expect(guard.canActivate(contextFor(admin))).toBe(true);
    expect(guard.canActivate(contextFor(sales))).toBe(true);
  });

  it('refuses a request with no user', () => {
    expect(() =>
      guardRequiring([UserRole.ADMIN]).canActivate(contextFor(undefined)),
    ).toThrow(ForbiddenException);
  });

  it('allows any signed-in user when the route declares no roles', () => {
    expect(guardRequiring(undefined).canActivate(contextFor(sales))).toBe(true);
  });

  it('only logs (does not block) when RBAC_ENFORCE=false outside production', () => {
    const env = { ...process.env };
    process.env.RBAC_ENFORCE = 'false';
    process.env.NODE_ENV = 'development';
    try {
      expect(
        guardRequiring([UserRole.ADMIN]).canActivate(contextFor(sales)),
      ).toBe(true);
      process.env.NODE_ENV = 'production';
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      expect(() =>
        guardRequiring([UserRole.ADMIN]).canActivate(contextFor(sales)),
      ).toThrow(ForbiddenException);
    } finally {
      process.env = env;
    }
  });
});
