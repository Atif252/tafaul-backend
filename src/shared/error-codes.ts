/**
 * Machine-readable `code` on every error response. Clients (the admin app,
 * the website) map these to their own wording, so a code is never renamed
 * once shipped; add a new one instead.
 */
export const ErrorCode = {
  // Generic, as in hhc-backend.
  GeneralError: 'GENERAL_ERROR',
  InvalidInput: 'INVALID_INPUT',
  ValidationError: 'VALIDATION_ERROR',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
  Unauthorized: 'UNAUTHORIZED',
  Conflict: 'CONFLICT',
  RateLimited: 'RATE_LIMITED',
  // A password change whose new password equals the current one.
  PasswordUnchanged: 'PASSWORD_UNCHANGED',
  InvalidCredentials: 'INVALID_CREDENTIALS',
  AccountInactive: 'ACCOUNT_INACTIVE',

  // Staff accounts.
  UserNotFound: 'USER_NOT_FOUND',
  EmailTaken: 'EMAIL_TAKEN',
  // An admin may not deactivate or demote themselves: the last admin doing
  // so would lock everyone out of staff management.
  CannotChangeSelf: 'CANNOT_CHANGE_SELF',
  // An assignee or salesperson who is deactivated.
  UserInactive: 'USER_INACTIVE',
  // Deleting a staff account that still has leads assigned or sales as
  // salesperson. details: { leads, sales } (counts).
  UserHasRecords: 'USER_HAS_RECORDS',

  // Inventory.
  ProjectNotFound: 'PROJECT_NOT_FOUND',
  BlockNotFound: 'BLOCK_NOT_FOUND',
  PlotNotFound: 'PLOT_NOT_FOUND',
  // In a priced project, an available plot offered on its own has no price.
  PlotPriceRequired: 'PLOT_PRICE_REQUIRED',
  // In a priced project, a block sold whole has available plots but no price.
  BlockPriceRequired: 'BLOCK_PRICE_REQUIRED',
  // A change would sell, reserve or free part of a block that is sold whole.
  BlockSoldWhole: 'BLOCK_SOLD_WHOLE',
  // Reserving a plot that is not available.
  PlotNotAvailable: 'PLOT_NOT_AVAILABLE',
  // A direct status change on a plot that an open reservation holds.
  PlotInOpenSale: 'PLOT_IN_OPEN_SALE',
  // Plots that don't belong to the project named in the request.
  PlotProjectMismatch: 'PLOT_PROJECT_MISMATCH',

  // Leads and sales.
  LeadNotFound: 'LEAD_NOT_FOUND',
  SaleNotFound: 'SALE_NOT_FOUND',
  // complete/cancel on a sale that is no longer reserved.
  InvalidStatusTransition: 'INVALID_STATUS_TRANSITION',
};
