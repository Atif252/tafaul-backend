/**
 * Refresh-token rotation with reuse detection. Pure decisions only;
 * AuthService does the queries.
 *
 * Every refresh token carries a `jti`, and the session remembers the one it
 * issued last (`refreshJti`) plus the one before it (`previousRefreshJti`).
 * A refresh swaps in a new `jti`, so each refresh token works once. Seeing an
 * older one again means a copy of it exists somewhere else: the session is
 * ended. That is what makes a long idle limit (30 days, sliding) safe.
 *
 *   refresh token presented                       result
 *   --------------------------------------------  --------------------------------------
 *   R2 jti === refreshJti                         accept and rotate
 *   R3 jti === previousRefreshJti, within         accept, re-issue on the current jti,
 *      ROTATION_GRACE_MS of the rotation          no second rotation (two refreshes fired
 *                                                 at once, e.g. two browser tabs)
 *   R4 anything else                              reuse: end the session, 401. Unless
 *                                                 REFRESH_REUSE_ENFORCE=false, which
 *                                                 only logs ("would end session") and
 *                                                 rotates like R2
 *
 * Revoked sessions, expired tokens and access tokens never get here: the
 * refresh strategy rejects them first.
 *
 * Copied from hhc-backend without its R1 (a session signed in before
 * rotation existed): every session here is created with a refreshJti, so a
 * refresh token without a matching jti is always R4.
 *
 * Known cost: if a refresh response is lost (the server rotated, the browser
 * never saw the new token), the next refresh is R4 and the user signs in
 * again. Rare, and the price of detecting stolen tokens.
 */

export const ROTATION_GRACE_MS = 60_000;

export type RefreshDecision = 'rotate' | 'reissue' | 'reuse';

export interface RotationState {
  refreshJti: string | null;
  previousRefreshJti: string | null;
  refreshRotatedAt: Date | null;
}

export function decideRefresh(
  presentedJti: string | null | undefined,
  session: RotationState,
  now: Date,
): RefreshDecision {
  if (!presentedJti || !session.refreshJti) return 'reuse';
  const presented = presentedJti;

  if (presented === session.refreshJti) return 'rotate'; // R2
  if (
    presented === session.previousRefreshJti &&
    session.refreshRotatedAt &&
    now.getTime() - session.refreshRotatedAt.getTime() <= ROTATION_GRACE_MS
  ) {
    return 'reissue'; // R3
  }
  return 'reuse'; // R4
}

/**
 * Milliseconds in a token lifetime written the way `jsonwebtoken` accepts it
 * here: "90d", "24h", "45m", "86400s" or a bare number of seconds. Null when
 * it can't be read, so callers can skip work rather than guess.
 */
export function durationToMs(
  value: string | number | undefined,
): number | null {
  if (typeof value === 'number') return value > 0 ? value * 1000 : null;
  const match = /^(\d+)\s*([smhd]?)$/i.exec(String(value ?? '').trim());
  if (!match) return null;
  const amount = Number(match[1]);
  const unitMs = { '': 1000, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[
    match[2].toLowerCase() as '' | 's' | 'm' | 'h' | 'd'
  ];
  return amount > 0 ? amount * unitMs : null;
}
