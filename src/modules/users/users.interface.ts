import { UserRole } from 'src/common/Enums/user.enum';
import { toRiyals } from 'src/common/utils/money';
import { PaginationParams } from 'src/shared/api.interfaces';

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoggedInAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A staff account as the API shows it. Never carries the password hash. */
export class UserResponseEntity {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoggedInAt: Date | null;
  createdAt: Date;
  updatedAt: Date;

  constructor(user: User) {
    this.id = user.id;
    this.name = user.name;
    this.email = user.email;
    this.phone = user.phone ?? null;
    this.role = user.role;
    this.isActive = Boolean(user.isActive);
    this.mustChangePassword = Boolean(user.mustChangePassword);
    this.lastLoggedInAt = user.lastLoggedInAt ?? null;
    this.createdAt = user.createdAt;
    this.updatedAt = user.updatedAt;
  }
}

/** Per-person figures on the staff list. */
export interface UserStats {
  leadsAssigned: number;
  openReservations: number;
  completedSales: number;
  /** Halalas, as summed by the database (may be a string). */
  completedSalesValue: number | string | null;
}

export class UserWithStatsResponseEntity extends UserResponseEntity {
  stats: {
    leadsAssigned: number;
    openReservations: number;
    completedSales: number;
    /** Riyals: the sum of the agreed prices of completed sales. */
    completedSalesValue: number;
  };

  constructor(user: User, stats: UserStats) {
    super(user);
    this.stats = {
      leadsAssigned: Number(stats.leadsAssigned) || 0,
      openReservations: Number(stats.openReservations) || 0,
      completedSales: Number(stats.completedSales) || 0,
      completedSalesValue: toRiyals(stats.completedSalesValue) ?? 0,
    };
  }
}

export interface GetUsersResult {
  data: Omit<PaginationParams, 'search' | 'startDate' | 'endDate'> & {
    users: UserWithStatsResponseEntity[];
  };
}

export interface GetUserResult {
  data: { user: UserResponseEntity };
}

/** Create and reset-password: the temporary password is shown this once. */
export interface UserWithPasswordResult {
  data: { user: UserResponseEntity; temporaryPassword: string };
}
