import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from './auth.interface';
import { ConfigurationService } from 'src/configuration/configuration.service';
import { DatabaseService } from 'src/database/database.service';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { isUsableAsAccessToken } from './token-type';
import { ErrorCode } from 'src/shared/error-codes';

const sessionExpired = () =>
  new UnauthorizedException({
    code: ErrorCode.Unauthorized,
    message: 'Session expired. Please log in again.',
  });

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigurationService,
    private dbService: DatabaseService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: configService.authConfig.jwtSecret,
      ignoreExpiration: false, // Enforce token expiration
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    // A refresh token is not a bearer credential. It carries the same claims
    // and the same signature as an access token but lives far longer, so it is
    // only ever exchanged at /auth/refresh-token. See token-type.ts.
    if (!isUsableAsAccessToken(payload.typ)) {
      throw new UnauthorizedException({
        code: ErrorCode.Unauthorized,
        message: 'Refresh tokens cannot be used to access the API.',
      });
    }

    // The token must point at a live session: logout, deactivation and a
    // password reset revoke sessions, and that has to end access at once
    // rather than when the access token expires.
    if (!payload.sid) throw sessionExpired();
    const { userModel, userSessionModel } = this.dbService.getModels();
    const session = await userSessionModel.findByPk(payload.sid);
    if (!session || session.revokedAt || session.userId !== payload.sub) {
      throw sessionExpired();
    }

    const user = await userModel.findByPk(payload.sub);
    if (!user || !user.isActive) throw sessionExpired();

    // The role comes from the database, not the token, so an Admin changing
    // someone's role takes effect on their next request (hhc-backend trusts
    // the token's role until it expires).
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      sid: payload.sid,
    };
  }
}
