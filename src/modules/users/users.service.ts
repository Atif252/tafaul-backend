import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/common/Enums/activity-log.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { temporaryPassword } from 'src/common/utils/temporary-password';
import { ErrorCode } from 'src/shared/error-codes';
import { ActivityLogService } from '../activity-log/activity-log.service';
import { BCRYPT_COST } from '../auth/auth.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersParamsDto } from './dto/users-params.dto';
import { User, UserStats } from './users.interface';
import { UsersRepository } from './users.repository';

const notFound = (userId: number) =>
  new NotFoundException({
    code: ErrorCode.UserNotFound,
    message: 'Staff member not found',
    details: { userId },
  });

const notOnYourself = (what: string) =>
  new BadRequestException({
    code: ErrorCode.CannotChangeSelf,
    message: `You can't ${what} your own account. Ask another admin.`,
  });

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepo: UsersRepository,
    private readonly activityLogService: ActivityLogService,
  ) {}

  async findAll(
    query: UsersParamsDto,
    paging: {
      offset: number;
      limit?: number;
      orderBy?: string;
      order: 'ASC' | 'DESC';
    },
  ): Promise<{ count: number; rows: { user: User; stats: UserStats }[] }> {
    const { count, rows } = await this.usersRepo.getList(
      {
        role: query.role,
        isActive:
          query.isActive === undefined ? undefined : query.isActive === 'true',
        search: query.search,
      },
      paging.offset,
      paging.limit,
      paging.orderBy,
      paging.order,
    );
    const stats = await this.usersRepo.statsFor(rows.map((u) => u.id));
    return {
      count,
      rows: rows.map((user) => ({ user, stats: stats.get(user.id)! })),
    };
  }

  /** Creates a staff account with a temporary password, returned this once. */
  async create(actor: AuthUser, dto: CreateUserDto) {
    if (await this.usersRepo.findByEmail(dto.email)) {
      throw new ConflictException({
        code: ErrorCode.EmailTaken,
        message: 'An account with this email already exists.',
      });
    }
    const password = temporaryPassword();
    const user = await this.usersRepo.create({
      name: dto.name,
      email: dto.email,
      phone: dto.phone || null,
      role: dto.role,
      password: await bcrypt.hash(password, BCRYPT_COST),
    });

    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(actor),
      action: ActivityAction.USER_CREATED,
      entityType: ActivityEntityType.USER,
      entityId: user.id,
      label: user.name,
      description: `${actor.name} created the ${user.role} account of ${user.name}`,
      metadata: { email: user.email, role: user.role },
    });

    const { password: _hash, ...profile } = user.toJSON();
    return { user: profile as User, temporaryPassword: password };
  }

  async update(actor: AuthUser, id: number, dto: UpdateUserDto) {
    const user = await this.usersRepo.findById(id);
    if (!user) throw notFound(id);
    if (user.id === actor.id && dto.role && dto.role !== user.role) {
      throw notOnYourself('change the role of');
    }

    const before = user.toJSON<User>();
    const patch: Partial<User> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.phone !== undefined) patch.phone = dto.phone || null;
    if (dto.role !== undefined) patch.role = dto.role;
    const changes = ActivityLogService.buildChanges(before, patch, [
      'name',
      'phone',
      'role',
    ]);
    if (changes) {
      await user.update(patch);
      void this.activityLogService.safeLog({
        ...ActivityLogService.actorFields(actor),
        action: ActivityAction.USER_UPDATED,
        entityType: ActivityEntityType.USER,
        entityId: user.id,
        label: user.name,
        description: `${actor.name} updated ${user.name}'s account`,
        changes,
      });
    }
    return user.toJSON<User>();
  }

  /** Deactivates an account and ends its sessions, so it is out at once. */
  async deactivate(actor: AuthUser, id: number) {
    const user = await this.usersRepo.findById(id);
    if (!user) throw notFound(id);
    if (user.id === actor.id) throw notOnYourself('deactivate');

    if (user.isActive) {
      await user.update({ isActive: false });
      void this.activityLogService.safeLog({
        ...ActivityLogService.actorFields(actor),
        action: ActivityAction.USER_DEACTIVATED,
        entityType: ActivityEntityType.USER,
        entityId: user.id,
        label: user.name,
        description: `${actor.name} deactivated ${user.name}`,
        changes: { isActive: { from: true, to: false } },
      });
    }
    // Always, even if already inactive: a session left over from before is
    // still ended.
    await this.usersRepo.revokeSessions(user.id);
    return user.toJSON<User>();
  }

  async activate(actor: AuthUser, id: number) {
    const user = await this.usersRepo.findById(id);
    if (!user) throw notFound(id);
    if (!user.isActive) {
      await user.update({ isActive: true });
      void this.activityLogService.safeLog({
        ...ActivityLogService.actorFields(actor),
        action: ActivityAction.USER_ACTIVATED,
        entityType: ActivityEntityType.USER,
        entityId: user.id,
        label: user.name,
        description: `${actor.name} reactivated ${user.name}`,
        changes: { isActive: { from: false, to: true } },
      });
    }
    return user.toJSON<User>();
  }

  /**
   * DELETE /users/:id: soft delete, only for an account with nothing to its
   * name (no leads assigned, no sales as salesperson); otherwise 409
   * USER_HAS_RECORDS with the counts, so the admin can reassign or deactivate
   * instead. Their sessions end at once.
   */
  async remove(actor: AuthUser, id: number): Promise<void> {
    const user = await this.usersRepo.findById(id);
    if (!user) throw notFound(id);
    if (user.id === actor.id) throw notOnYourself('delete');

    const counts = await this.usersRepo.recordCounts(user.id);
    if (counts.leads || counts.sales) {
      throw new ConflictException({
        code: ErrorCode.UserHasRecords,
        message: `${user.name} still has ${counts.leads} lead(s) assigned and ${counts.sales} sale(s). Reassign the leads, or deactivate the account instead.`,
        details: counts,
      });
    }

    await this.usersRepo.revokeSessions(user.id);
    await this.usersRepo.softDelete(user.id);
    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(actor),
      action: ActivityAction.USER_DELETED,
      entityType: ActivityEntityType.USER,
      entityId: user.id,
      label: user.name,
      description: `${actor.name} deleted the account of ${user.name}`,
      metadata: { email: user.email, role: user.role },
    });
  }

  /**
   * A new temporary password for someone locked out. Their sessions end and
   * they must change it after signing in. Not for your own account: use
   * PATCH /auth/change-password.
   */
  async resetPassword(actor: AuthUser, id: number) {
    const user = await this.usersRepo.findById(id);
    if (!user) throw notFound(id);
    if (user.id === actor.id) throw notOnYourself('reset the password of');

    const password = temporaryPassword();
    await user.update({
      password: await bcrypt.hash(password, BCRYPT_COST),
      mustChangePassword: true,
    });
    await this.usersRepo.revokeSessions(user.id);

    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(actor),
      action: ActivityAction.USER_PASSWORD_RESET,
      entityType: ActivityEntityType.USER,
      entityId: user.id,
      label: user.name,
      description: `${actor.name} reset ${user.name}'s password`,
    });

    const { password: _hash, ...profile } = user.toJSON();
    return { user: profile as User, temporaryPassword: password };
  }
}
