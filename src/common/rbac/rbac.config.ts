/**
 * RBAC enforcement kill-switch, read directly from env so it works in guards,
 * the ownership helper, and outside DI (tests/scripts) alike.
 *
 * Enforced by default. Set RBAC_ENFORCE=false to make the role/ownership guards
 * LOG would-be denials instead of throwing: an emergency valve if a rule
 * misfires, without a redeploy. Ignored in production, where a forgotten flag
 * would open every admin-only route to Sales.
 */
export const isRbacEnforced = (): boolean => {
  if (process.env.RBAC_ENFORCE === 'false') {
    if (process.env.NODE_ENV === 'production') {
      console.error(
        '[RBAC] RBAC_ENFORCE=false is IGNORED in production — RBAC stays enforced.',
      );
      return true;
    }
    return false;
  }
  return true;
};
