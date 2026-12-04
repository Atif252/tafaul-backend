/**
 * The `typ` claim that tells an access token apart from a refresh token.
 *
 * Both tokens are signed with the same secret. Without this claim a refresh
 * token (30 days) would be a fully valid access token (1 hour): one captured
 * from a device or a log would be a working API credential for the whole
 * refresh window rather than something that has to be exchanged at
 * `/auth/refresh-token` first.
 *
 * hhc-backend accepts a refresh token with no `typ` for a transition window,
 * because it had tokens issued before the claim existed. This API never did,
 * so both checks are strict.
 */
export const TOKEN_TYPE_ACCESS = 'access';
export const TOKEN_TYPE_REFRESH = 'refresh';

/** Whether a token may be presented as a bearer credential on an authenticated route. */
export function isUsableAsAccessToken(typ?: string): boolean {
  return typ === TOKEN_TYPE_ACCESS;
}

/** Whether a token may be exchanged at `/auth/refresh-token`. */
export function isUsableAsRefreshToken(typ?: string): boolean {
  return typ === TOKEN_TYPE_REFRESH;
}
