import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { JwtPayload } from './auth.interface';
import { ConfigurationService } from 'src/configuration/configuration.service';
import { DatabaseService } from 'src/database/database.service';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { isUsableAsRefreshToken } from './token-type';
import { ErrorCode } from 'src/shared/error-codes';

// The refresh token may come in the body ({ refreshToken }) or in
// `Authorization: Bearer <refreshToken>`, as in hhc-backend, so a client can
// use whichever its HTTP layer makes easier.
const fromRefreshTokenBody = (req: Request): string | null => {
  const body = (req?.body ?? {}) as Record<string, unknown>;
  return typeof body.refreshToken === 'string' ? body.refreshToken : null;
};

const sessionExpired = () =>
  new UnauthorizedException({
    code: ErrorCode.Unauthorized,
    message: 'Session expired. Please log in again.',
  });

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(
    private configService: ConfigurationService,
    private dbService: DatabaseService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        fromRefreshTokenBody,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      secretOrKey: configService.authConfig.jwtSecret,
      ignoreExpiration: false,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    // Only a refresh token buys a new token pair. An access token presented
    // here would let a short-lived credential renew itself indefinitely.
    if (!isUsableAsRefreshToken(payload.typ)) {
      throw new UnauthorizedException({
        code: ErrorCode.Unauthorized,
        message: 'An access token cannot be exchanged for new tokens.',
      });
    }

    if (!payload.sid) throw sessionExpired();
    const { userModel, userSessionModel } = this.dbService.getModels();
    const session = await userSessionModel.findByPk(payload.sid);
    if (!session || session.revokedAt || session.userId !== payload.sub) {
      throw sessionExpired();
    }

    const user = await userModel.findByPk(payload.sub);
    if (!user || !user.isActive) throw sessionExpired();

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      sid: payload.sid,
      jti: payload.jti,
    };
  }
}
