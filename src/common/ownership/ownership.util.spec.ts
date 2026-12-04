import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '../Enums/user.enum';
import { assertOwnership, ownerScope } from './ownership.util';

describe('assertOwnership', () => {
  it('lets an admin act on anyone’s record', () => {
    expect(() =>
      assertOwnership({
        role: UserRole.ADMIN,
        actorId: 1,
        record: { ownerId: 7 },
      }),
    ).not.toThrow();
  });

  it('lets Sales act on a record assigned to them', () => {
    expect(() =>
      assertOwnership({
        role: UserRole.SALES,
        actorId: 7,
        record: { ownerId: 7 },
      }),
    ).not.toThrow();
  });

  it('refuses Sales on someone else’s record', () => {
    expect(() =>
      assertOwnership({
        role: UserRole.SALES,
        actorId: 7,
        record: { ownerId: 8 },
      }),
    ).toThrow(ForbiddenException);
  });

  it('refuses Sales on an unassigned record (Admin only until assigned)', () => {
    expect(() =>
      assertOwnership({
        role: UserRole.SALES,
        actorId: 7,
        record: { ownerId: null },
      }),
    ).toThrow(ForbiddenException);
  });

  it('answers 404 for a missing record, for everyone', () => {
    expect(() =>
      assertOwnership({ role: UserRole.ADMIN, actorId: 1, record: null }),
    ).toThrow(NotFoundException);
  });

  it('compares ids as numbers (BIGINT-as-string safe)', () => {
    expect(() =>
      assertOwnership({
        role: UserRole.SALES,
        actorId: 7,
        record: { ownerId: '7' as unknown as number },
      }),
    ).not.toThrow();
  });
});

describe('ownerScope', () => {
  it('keeps an admin’s own filter (or none)', () => {
    expect(ownerScope({ id: 1, role: UserRole.ADMIN }, 9)).toBe(9);
    expect(ownerScope({ id: 1, role: UserRole.ADMIN }, undefined)).toBe(
      undefined,
    );
    expect(ownerScope({ id: 1, role: UserRole.ADMIN }, null)).toBe(null);
  });

  it('pins Sales to themselves whatever they ask for', () => {
    expect(ownerScope({ id: 7, role: UserRole.SALES }, 9)).toBe(7);
    expect(ownerScope({ id: 7, role: UserRole.SALES }, undefined)).toBe(7);
    expect(ownerScope({ id: 7, role: UserRole.SALES }, null)).toBe(7);
  });
});
