import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

// Routes through JwtRefreshStrategy ('jwt-refresh'), which accepts the refresh
// token from the request body or the Authorization header and verifies
// signature, expiration, token type, the user and the session.
@Injectable()
export class JwtRefreshGuard extends AuthGuard('jwt-refresh') {}
