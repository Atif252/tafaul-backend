/**
 * Staff roles. Admin runs everything; Sales works the leads assigned to them
 * and records reservations and sales for them. Accounts are only ever created
 * by an Admin (POST /users); there is no self sign-up.
 */
export enum UserRole {
  ADMIN = 'admin',
  SALES = 'sales',
}
