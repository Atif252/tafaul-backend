/** Where a lead came from: the public interest form, or typed in by staff. */
export enum LeadSource {
  FORM = 'form',
  MANUAL = 'manual',
}

/**
 * The follow-up pipeline. `reserved` and `won` are also set by the sales flow:
 * reserving plots for a lead marks it reserved, completing the sale marks it
 * won.
 */
export enum LeadStatus {
  NEW = 'new',
  CONTACTED = 'contacted',
  RESERVED = 'reserved',
  WON = 'won',
  LOST = 'lost',
}

/** Statuses that still need someone's attention ("my open leads"). */
export const OPEN_LEAD_STATUSES: LeadStatus[] = [
  LeadStatus.NEW,
  LeadStatus.CONTACTED,
  LeadStatus.RESERVED,
];
