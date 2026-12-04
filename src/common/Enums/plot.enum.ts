/** What a plot is zoned for. Same values as the public site's plan data. */
export enum PlotUse {
  RESIDENTIAL = 'residential',
  MIXED = 'mixed',
}

/**
 * How a plot is offered:
 * - individual: on its own, at its own price
 * - developer: on its own, flagged for developers (has a frontage)
 * - block: only as part of its whole block (blocks.wholeSale), at the
 *   block's price. Such a plot is never sold, reserved or freed alone.
 */
export enum PlotSale {
  INDIVIDUAL = 'individual',
  DEVELOPER = 'developer',
  BLOCK = 'block',
}

/**
 * available -> reserved (a sale is reserved), reserved -> sold (the sale is
 * completed), reserved -> available (the sale is cancelled, Admin only).
 * An Admin may also set a status directly on plots that are not in an open
 * reservation.
 */
export enum PlotStatus {
  AVAILABLE = 'available',
  RESERVED = 'reserved',
  SOLD = 'sold',
}
