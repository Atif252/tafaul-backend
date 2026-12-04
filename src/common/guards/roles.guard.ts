import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { UserRole } from '../Enums/user.enum';
import { isRbacEnforced } from '../rbac/rbac.config';
import { ErrorCode } from 'src/shared/error-codes';

/**
 * Role-based authorization. Reads the roles declared via @Roles() and checks
 * them against the authenticated user's role (populated by JwtAuthGuard).
 * Must run AFTER JwtAuthGuard: @UseGuards(JwtAuthGuard, RolesGuard).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No @Roles() on the route → no role restriction (auth still enforced).
    // scripts/check-route-authz.js refuses a route without one, so this only
    // happens on purpose.
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const role = request.user?.role as UserRole | undefined;

    if (!role || !requiredRoles.includes(role)) {
      const path = (request.originalUrl || request.url || '').split('?')[0];
      const msg = `route=${request.method} ${path} actorId=${request.user?.id} role=${role} required=${requiredRoles.join('|')}`;
      // Honor the kill-switch: log instead of block when enforcement is off.
      if (!isRbacEnforced()) {
        this.logger.warn(`[ROLES-SHADOW] ${msg}`);
        return true;
      }
      this.logger.warn(`[ROLES-DENY] ${msg}`);
      throw new ForbiddenException({
        code: ErrorCode.Forbidden,
        message: 'You do not have permission to perform this action',
      });
    }

    return true;
  }
}
