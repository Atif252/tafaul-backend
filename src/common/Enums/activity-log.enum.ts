export enum ActivityAction {
  // Plots and blocks. `changes` carries { price | status: { from, to } } with
  // prices in riyals, the unit staff see.
  PLOT_PRICE_CHANGED = 'PLOT_PRICE_CHANGED',
  PLOT_STATUS_CHANGED = 'PLOT_STATUS_CHANGED',
  BLOCK_PRICE_CHANGED = 'BLOCK_PRICE_CHANGED',

  // Leads. LEAD_CREATED from the public form carries the SYSTEM actor.
  LEAD_CREATED = 'LEAD_CREATED',
  LEAD_ASSIGNED = 'LEAD_ASSIGNED',
  LEAD_STATUS_CHANGED = 'LEAD_STATUS_CHANGED',
  LEAD_NOTE_ADDED = 'LEAD_NOTE_ADDED',
  // Removal. A deleted lead is soft-deleted (still counted in figures it was
  // part of). Anonymising also blanks the lead's earlier rows: their label,
  // the name and mobile in descriptions and changes.
  LEAD_DELETED = 'LEAD_DELETED',
  LEAD_ANONYMISED = 'LEAD_ANONYMISED',

  // Sales. The plots each sale moved are listed in metadata.plotNos; every
  // plot also gets its own PLOT_STATUS_CHANGED row so its history is complete.
  SALE_RESERVED = 'SALE_RESERVED',
  SALE_COMPLETED = 'SALE_COMPLETED',
  SALE_CANCELLED = 'SALE_CANCELLED',

  // Staff accounts.
  USER_CREATED = 'USER_CREATED',
  USER_UPDATED = 'USER_UPDATED',
  USER_DEACTIVATED = 'USER_DEACTIVATED',
  USER_ACTIVATED = 'USER_ACTIVATED',
  USER_PASSWORD_RESET = 'USER_PASSWORD_RESET',
  USER_PASSWORD_CHANGED = 'USER_PASSWORD_CHANGED',
  USER_DELETED = 'USER_DELETED',
}

export enum ActivityEntityType {
  PLOT = 'PLOT',
  BLOCK = 'BLOCK',
  LEAD = 'LEAD',
  SALE = 'SALE',
  USER = 'USER',
}

/** actorRole for rows written without a signed-in user (the public form). */
export const SYSTEM_ACTOR_ROLE = 'SYSTEM';
