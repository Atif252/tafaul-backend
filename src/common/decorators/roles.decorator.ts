import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../Enums/user.enum';

export const ROLES_KEY = 'roles';

/**
 * Restrict a route (or controller) to the given roles. Must be combined with
 * JwtAuthGuard + RolesGuard, e.g.:
 *
 *   @UseGuards(JwtAuthGuard, RolesGuard)
 *   @Roles(UserRole.ADMIN)
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
