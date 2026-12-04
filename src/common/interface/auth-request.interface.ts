import { Request } from 'express';
import { UserRole } from 'src/common/Enums/user.enum';

/** The signed-in staff member, as JwtStrategy puts it on the request. */
export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  name: string;
  sid?: string;
  /** Set by the refresh strategy only: the presented refresh token's jti. */
  jti?: string;
}

export interface AuthRequest extends Request {
  user: AuthUser;
}
