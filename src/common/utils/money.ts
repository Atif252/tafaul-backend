/**
 * Money is stored as integer halalas (BIGINT) and shown as riyals, matching the
 * public site's charges(): integer arithmetic never drifts, and every rounding
 * happens once, to the nearest halala.
 *
 * Sequelize hands BIGINT back as a string on PostgreSQL (and on MySQL for very
 * large values), so everything that reads a stored amount goes through
 * halalasOf() rather than trusting typeof.
 */

/** Riyals (as sent by a client) → halalas. Null stays null. */
export function toHalalas(riyals: number | null | undefined): number | null {
  if (riyals === null || riyals === undefined) return null;
  return Math.round(riyals * 100);
}

/** A stored BIGINT (number or numeric string) → halalas as a number. */
export function halalasOf(stored: unknown): number | null {
  if (stored === null || stored === undefined || stored === '') return null;
  const value = Number(stored);
  return Number.isFinite(value) ? value : null;
}

/** A stored BIGINT → riyals for the API. Null stays null. */
export function toRiyals(stored: unknown): number | null {
  const halalas = halalasOf(stored);
  return halalas === null ? null : halalas / 100;
}

/**
 * A price moved by a percentage, rounded to the nearest halala. Computed as
 * halalas × (100 + percent) / 100 so a whole-number percent of a whole-halala
 * price stays exact.
 */
export function adjustByPercent(halalas: number, percent: number): number {
  return Math.round((halalas * (100 + percent)) / 100);
}

/** A stored DECIMAL (number or numeric string) → number, null kept. */
export function decimalOf(stored: unknown): number | null {
  if (stored === null || stored === undefined || stored === '') return null;
  const value = Number(stored);
  return Number.isFinite(value) ? value : null;
}
