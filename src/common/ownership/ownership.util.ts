import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { UserRole } from '../Enums/user.enum';
import { isRbacEnforced } from '../rbac/rbac.config';
import { ErrorCode } from 'src/shared/error-codes';

const logger = new Logger('Ownership');

export interface AssertOwnershipOpts {
  role: UserRole;
  actorId: number;
  /**
   * The loaded record whose ownership is being checked, reduced to its owner:
   * a lead's assignedToId, a sale's salespersonId.
   */
  record: { ownerId?: number | null } | null | undefined;
  /** Label for logs, e.g. 'lead #12'. */
  context?: string;
}

/**
 * Service-level ownership check for opaque `:id` routes where the owner is only
 * known after loading the record (e.g. GET /leads/:id). Call immediately after
 * fetching the record:
 *
 *   const lead = await repo.findById(id);
 *   assertOwnership({ role: user.role, actorId: user.id, record: lead && { ownerId: lead.assignedToId } });
 *
 * ADMIN passes. SALES requires ownerId === actorId: a lead nobody is assigned
 * to is Admin-only until it is assigned. Null record → NotFound. Honors the
 * RBAC_ENFORCE kill-switch (logs instead of throwing when disabled).
 */
export function assertOwnership(opts: AssertOwnershipOpts): void {
  const { role, actorId, record, context } = opts;

  if (record === null || record === undefined) {
    throw new NotFoundException({
      code: ErrorCode.NotFound,
      message: 'Resource not found',
    });
  }
  if (role === UserRole.ADMIN) return;

  const ok =
    role === UserRole.SALES &&
    record.ownerId != null &&
    Number(record.ownerId) === Number(actorId);

  if (ok) return;

  const msg = `actorId=${actorId} role=${role} recordOwner=${record.ownerId ?? 'none'} context=${context ?? ''}`;
  if (!isRbacEnforced()) {
    logger.warn(`[OWNERSHIP-SHADOW] ${msg}`);
    return;
  }
  logger.warn(`[OWNERSHIP-DENY] ${msg}`);
  throw new ForbiddenException({
    code: ErrorCode.Forbidden,
    message: 'You do not have access to this resource.',
  });
}

/**
 * For list routes: the owner filter a caller is held to. Admin sees all (the
 * requested filter, if any, stands); Sales always sees only their own, whatever
 * they asked for.
 */
export function ownerScope(
  user: { id: number; role: UserRole },
  requested?: number | null,
): number | null | undefined {
  return user.role === UserRole.ADMIN ? requested : user.id;
}
