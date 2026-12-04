/** Columns GET /leads may sort by. */
export const LEAD_ORDER_BY = ['createdAt', 'updatedAt', 'name', 'status'];

/** Most rows one CSV export returns. */
export const MAX_EXPORT_ROWS = 10_000;

/** The per-mobile window for INTEREST_LIMIT_PER_HOUR. */
export const INTEREST_WINDOW_MS = 60 * 60 * 1000;
