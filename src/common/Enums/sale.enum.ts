/**
 * reserved -> completed (plots become sold, the lead is won)
 * reserved -> cancelled (Admin only; plots become available again)
 * Completed and cancelled are final.
 */
export enum SaleStatus {
  RESERVED = 'reserved',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}
