import { randomBytes } from 'crypto';

/**
 * A one-time password an Admin hands to a new or locked-out member of staff.
 * 12 characters from an alphabet without look-alikes (0/O, 1/l/I), so it can
 * be read out over the phone. The account is flagged mustChangePassword until
 * its owner sets their own.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function temporaryPassword(length = 12): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}
