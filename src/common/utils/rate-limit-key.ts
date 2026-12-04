import type { Request } from 'express';

/**
 * Verifies a JWT and returns its payload, throwing on any failure (bad
 * signature, expired, malformed). Wired to `JwtService.verify` in main.ts;
 * injected so the key logic stays a pure, testable function.
 */
export type TokenVerifier = (token: string) => unknown;

/**
 * Bucket key for the global API rate limiter.
 *
 * Decision table:
 *
 * | Authorization header | Token verifies      | `sub` claim | Key          |
 * |----------------------|---------------------|-------------|--------------|
 * | `Bearer <jwt>`       | yes                 | present     | `user:<sub>` |
 * | `Bearer <jwt>`       | yes                 | missing     | `ip:<ip>`    |
 * | `Bearer <jwt>`       | no (bad / expired)  | -           | `ip:<ip>`    |
 * | missing / not Bearer | -                   | -           | `ip:<ip>`    |
 *
 * Why per user: staff in one office, and phones on a carrier's
 * CGNAT, share one public IP. An IP-keyed bucket (hhc-backend, 2026-08-27)
 * let a whole office lock itself out. Keying authenticated traffic by `sub` gives each
 * person their own budget regardless of network.
 *
 * Why VERIFY rather than just decode: an unverified `sub` would let anyone
 * mint a fresh bucket per request by forging the claim, which is a full
 * bypass. Verification is a cheap HS256 check.
 *
 * Why this never rejects: an invalid or expired token is the auth guard's
 * problem (401). The limiter only decides which bucket a request draws
 * from, so on any doubt it falls back to the IP bucket - the same behaviour
 * anonymous traffic gets.
 */
export function rateLimitKey(req: Request, verify: TokenVerifier): string {
  const token = extractBearerToken(req.headers?.authorization);
  if (token) {
    const sub = verifiedSubject(token, verify);
    if (sub !== undefined) {
      return `user:${sub}`;
    }
  }
  return `ip:${req.ip ?? req.socket?.remoteAddress ?? 'unknown'}`;
}

/**
 * Same parsing rules as passport-jwt's `fromAuthHeaderAsBearerToken`:
 * `<scheme> <token>`, scheme matched case-insensitively.
 */
export function extractBearerToken(
  header: string | string[] | undefined,
): string | undefined {
  if (typeof header !== 'string') {
    return undefined;
  }
  const match = /^(\S+)\s+(\S+)$/.exec(header.trim());
  if (!match || match[1].toLowerCase() !== 'bearer') {
    return undefined;
  }
  return match[2];
}

function verifiedSubject(
  token: string,
  verify: TokenVerifier,
): string | undefined {
  let payload: unknown;
  try {
    payload = verify(token);
  } catch {
    return undefined;
  }
  if (typeof payload !== 'object' || payload === null) {
    return undefined;
  }
  const sub = (payload as { sub?: unknown }).sub;
  if (typeof sub === 'number' && Number.isFinite(sub)) {
    return String(sub);
  }
  if (typeof sub === 'string' && sub.trim() !== '') {
    return sub;
  }
  return undefined;
}
