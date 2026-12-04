/** Columns GET /projects/:slug/plots may sort by ("block" sorts by block number). */
export const PLOT_ORDER_BY = [
  'no',
  'block',
  'area',
  'price',
  'status',
  'updatedAt',
];

/** Bulk actions on a selection of plots or a whole block. */
export const BULK_ACTIONS = ['setStatus', 'setPrice', 'adjustPercent'] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** Most plot ids one GET /projects/:slug/plots?ids= may ask for. */
export const MAX_PLOT_IDS = 200;

/** Largest selection one bulk request may change. */
export const MAX_BULK_PLOTS = 2000;

/** Upper bound on a price in riyals, so a typo can't store 10^15. */
export const MAX_PRICE_RIYALS = 1_000_000_000;

/** How many activity rows GET /plots/:id returns as the plot's history. */
export const PLOT_HISTORY_LIMIT = 100;
