import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Op } from 'sequelize';

import { ErrorCode } from 'src/shared/error-codes';
import { ConfigurationService } from 'src/configuration/configuration.service';
import { DatabaseService } from 'src/database/database.service';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/common/Enums/activity-log.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { ActivityLogService } from '../activity-log/activity-log.service';
import { UserPayload } from './auth.interface';
import { TOKEN_TYPE_ACCESS, TOKEN_TYPE_REFRESH } from './token-type';
import { decideRefresh, durationToMs } from './refresh-rotation';

export const BCRYPT_COST = 10;

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

/**
 * A refresh token was presented after it had already been rotated away (rule
 * R4 in refresh-rotation.ts). The session is ended by the time this is thrown.
 */
export class RefreshTokenReusedException extends UnauthorizedException {
  constructor(readonly sessionId: string) {
    super({
      code: ErrorCode.Unauthorized,
      message: 'Session expired. Please log in again.',
    });
  }
}

const invalidCredentials = () =>
  new UnauthorizedException({
    code: ErrorCode.InvalidCredentials,
    message: 'Invalid credentials',
  });

const sessionExpired = () =>
  new UnauthorizedException({
    code: ErrorCode.Unauthorized,
    message: 'Session expired. Please log in again.',
  });

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private jwtService: JwtService,
    private configService: ConfigurationService,
    private dbService: DatabaseService,
    private activityLogService: ActivityLogService,
  ) {}

  private get models() {
    return this.dbService.getModels();
  }

  /**
   * Email + password → the user. The same "Invalid credentials" whether the
   * email is unknown or the password wrong, so the form can't be used to find
   * out who has an account. A deactivated account is told so only after the
   * right password.
   */
  async validateUser(email: string, password: string) {
    const user = await this.models.userModel
      .scope('withPassword')
      .findOne({ where: { email: email.trim().toLowerCase() } });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw invalidCredentials();
    }
    if (!user.isActive) {
      throw new UnauthorizedException({
        code: ErrorCode.AccountInactive,
        message: 'This account has been deactivated. Please contact an admin.',
      });
    }
    return user;
  }

  /**
   * `refreshJti` goes into the refresh token as its `jti`; the session row
   * keeps the same value so a refresh can tell the latest token from an
   * older copy (see refresh-rotation.ts).
   */
  private signTokenPair(
    user: UserPayload,
    sid: string,
    refreshJti: string,
  ): SessionTokens {
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      sid,
    };
    // The two tokens are otherwise identical and share a signing secret, so
    // without `typ` a refresh token is a long-lived access token. See
    // token-type.ts.
    const accessToken = this.jwtService.sign(
      { ...payload, typ: TOKEN_TYPE_ACCESS },
      { expiresIn: this.configService.authConfig.jwtExpirationTime as any },
    );
    const refreshToken = this.jwtService.sign(
      { ...payload, typ: TOKEN_TYPE_REFRESH },
      {
        expiresIn: this.configService.authConfig
          .jwtRefreshTokenExpirationTime as any,
        jwtid: refreshJti,
      },
    );
    return { accessToken, refreshToken };
  }

  /** When a refresh token signed at `now` expires; null if the TTL can't be read. */
  private refreshExpiresAt(now: Date): Date | null {
    const ms = durationToMs(
      this.configService.authConfig.jwtRefreshTokenExpirationTime,
    );
    return ms === null ? null : new Date(now.getTime() + ms);
  }

  /**
   * Opens a new session and signs its tokens. Unlike hhc-backend there is no
   * single-device rule: staff use the admin on a laptop and a phone at once,
   * and each device gets its own session.
   */
  async createSessionAndSignTokens(
    user: UserPayload,
    deviceLabel?: string,
  ): Promise<SessionTokens> {
    const now = new Date();
    const refreshJti = randomUUID();
    const session = await this.models.userSessionModel.create({
      id: randomUUID(),
      userId: user.id,
      deviceLabel: deviceLabel?.slice(0, 255) ?? null,
      lastSeenAt: now,
      refreshJti,
      refreshRotatedAt: now,
      refreshExpiresAt: this.refreshExpiresAt(now),
    });
    await this.models.userModel.update(
      { lastLoggedInAt: now },
      { where: { id: user.id } },
    );
    return this.signTokenPair(user, session.id, refreshJti);
  }

  /**
   * Issues a new token pair for a live session, rotating the refresh token
   * (rules R2-R4 in refresh-rotation.ts). `presentedJti` is the `jti` of the
   * refresh token the client sent.
   *
   * The rotation is a conditional update on the jti it read, so when two
   * refreshes race only one rotates; the other re-reads the session and,
   * finding its token one step behind within the grace window, gets a pair
   * on the new jti.
   *
   * Throws RefreshTokenReusedException after ending the session when the
   * token was already rotated away.
   */
  async refresh(
    user: UserPayload,
    presentedJti?: string | null,
  ): Promise<SessionTokens> {
    if (!user.sid) throw sessionExpired();
    const sessionModel = this.models.userSessionModel;

    for (let attempt = 0; attempt < 2; attempt++) {
      const session = await sessionModel.findByPk(user.sid);
      if (!session || session.revokedAt) throw sessionExpired();
      const now = new Date();
      const decision = decideRefresh(presentedJti, session, now);

      if (
        decision === 'reuse' &&
        !this.configService.authConfig.refreshReuseEnforce
      ) {
        // Log-only mode: record what enforcement would do, then serve the
        // token as if it were current.
        this.logger.warn(
          `Refresh token reuse (log only, would end session ${session.id}) for user ${session.userId}`,
        );
      } else if (decision === 'reuse') {
        await sessionModel.update(
          { revokedAt: now },
          { where: { id: session.id, revokedAt: { [Op.is]: null } } },
        );
        this.logger.warn(
          `Refresh token reuse: ended session ${session.id} for user ${session.userId}`,
        );
        throw new RefreshTokenReusedException(session.id);
      }

      if (decision === 'reissue') {
        await session.update({
          lastSeenAt: now,
          refreshExpiresAt: this.refreshExpiresAt(now),
        });
        return this.signTokenPair(user, user.sid, session.refreshJti!);
      }

      const nextJti = randomUUID();
      const [rotated] = await sessionModel.update(
        {
          refreshJti: nextJti,
          previousRefreshJti: session.refreshJti,
          refreshRotatedAt: now,
          refreshExpiresAt: this.refreshExpiresAt(now),
          lastSeenAt: now,
        },
        {
          where: {
            id: session.id,
            revokedAt: { [Op.is]: null },
            refreshJti: session.refreshJti ?? { [Op.is]: null },
          },
        },
      );
      if (rotated) return this.signTokenPair(user, user.sid, nextJti);
      // Another refresh rotated (or ended the session) first: decide again
      // against what it wrote.
    }
    throw sessionExpired();
  }

  /** Ends the session. True when this call ended it. */
  async logout(sid: string): Promise<boolean> {
    const [updated] = await this.models.userSessionModel.update(
      { revokedAt: new Date() },
      { where: { id: sid, revokedAt: { [Op.is]: null } } },
    );
    return updated > 0;
  }

  async me(userId: number) {
    const user = await this.models.userModel.findByPk(userId);
    if (!user) throw sessionExpired();
    return user.toJSON();
  }

  /**
   * Changes the caller's own password. The current one is always required,
   * including for a temporary password (hhc-backend skips it on the first
   * change; here the person has just typed the temporary one to sign in, so
   * asking again costs nothing and stops a left-open session being taken
   * over). Every other session of the account is ended.
   */
  async changePassword(
    actor: AuthUser,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.models.userModel
      .scope('withPassword')
      .findByPk(actor.id);
    if (!user) throw sessionExpired();

    if (!(await bcrypt.compare(currentPassword, user.password))) {
      throw new UnauthorizedException({
        code: ErrorCode.InvalidCredentials,
        message: 'Current password is incorrect',
      });
    }
    if (await bcrypt.compare(newPassword, user.password)) {
      throw new BadRequestException({
        code: ErrorCode.PasswordUnchanged,
        message:
          'Your new password must be different from your current password.',
      });
    }

    await user.update({
      password: await bcrypt.hash(newPassword, BCRYPT_COST),
      mustChangePassword: false,
    });
    await this.models.userSessionModel.update(
      { revokedAt: new Date() },
      {
        where: {
          userId: user.id,
          revokedAt: { [Op.is]: null },
          ...(actor.sid && { id: { [Op.ne]: actor.sid } }),
        },
      },
    );

    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(actor),
      action: ActivityAction.USER_PASSWORD_CHANGED,
      entityType: ActivityEntityType.USER,
      entityId: user.id,
      label: user.name,
      description: `${user.name} changed their password`,
    });
  }
}
