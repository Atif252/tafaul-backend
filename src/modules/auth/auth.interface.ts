import { UserRole } from 'src/common/Enums/user.enum';
import { UserResponseEntity } from '../users/users.interface';

export interface JwtPayload {
  sub: number;
  email: string;
  role: UserRole;
  /** Session id: a user_sessions row. Revoking it ends both tokens. */
  sid: string;
  /** 'access' or 'refresh'; see token-type.ts. */
  typ: string;
  /** Refresh tokens only: the rotation id the session checks on refresh. */
  jti?: string;
}

export interface UserPayload {
  id: number;
  email: string;
  role: UserRole;
  sid?: string;
}

export class AuthResponseEntity {
  accessToken: string;
  refreshToken: string;

  constructor(data: { accessToken: string; refreshToken: string }) {
    this.accessToken = data.accessToken;
    this.refreshToken = data.refreshToken;
  }
}

export interface LoginResult {
  data: {
    tokens: AuthResponseEntity;
    user: UserResponseEntity;
  };
}

export interface RefreshResult {
  data: {
    tokens: AuthResponseEntity;
  };
}

export interface MeResult {
  data: { user: UserResponseEntity };
}
