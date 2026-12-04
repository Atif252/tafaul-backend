import { createHash, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { isIP } from 'net';

/**
 * The website's server forwards the interest form, so every lead reaches the
 * API from the same (Vercel) address and one per-IP bucket would be shared by
 * every visitor. The site therefore sends two headers with the form:
 *
 *   x-site-secret: <REVALIDATE_SECRET>   proves the request is the site's
 *   x-client-ip:   <visitor's address>   the address the site saw
 *
 * Only when the secret matches (compared in constant time) and the address is
 * a valid IPv4/IPv6 address is the bucket keyed on it. Anything else (no
 * headers, a wrong secret, a malformed address, no secret configured) falls
 * back to the connecting address, so a caller can't pick its own bucket by
 * sending x-client-ip.
 */

function header(req: Request, name: string): string | undefined {
  const value = req.headers?.[name];
  return Array.isArray(value) ? value[0] : value;
}

/** Constant-time comparison that does not leak the expected length. */
export function secretMatches(given: unknown, expected: string): boolean {
  if (!expected || typeof given !== 'string' || given === '') return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** The visitor's address the site vouches for, or null. */
export function trustedClientIp(
  req: Request,
  siteSecret: string,
): string | null {
  const clientIp = header(req, 'x-client-ip')?.trim();
  if (!clientIp || isIP(clientIp) === 0) return null;
  return secretMatches(header(req, 'x-site-secret'), siteSecret)
    ? clientIp
    : null;
}

/** Bucket key for the POST /public/leads limiter. */
export function publicLeadsRateLimitKey(
  req: Request,
  siteSecret: string,
): string {
  const ip =
    trustedClientIp(req, siteSecret) ??
    req.ip ??
    req.socket?.remoteAddress ??
    'unknown';
  return `ip:${ip}`;
}
