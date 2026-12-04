/**
 * The human label every activity row carries in `metadata.label`, so the log
 * reads "قطعة 56" or a person's name without joining the record (which may
 * since have been deleted or anonymised). GET /activity-logs returns it as
 * `entityLabel`.
 */
export const plotLabel = (no: number) => `قطعة ${no}`;
export const blockLabel = (no: number) => `بلك ${no}`;

/** What an anonymised lead is called, in the lead and in its old log rows. */
export const ANONYMISED_LEAD_NAME = 'عميل محذوف';
