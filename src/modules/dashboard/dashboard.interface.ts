import { ActivityLogResponseEntity } from '../activity-log/activity-log.interface';
import { ProjectResponseEntity } from '../projects/projects.interface';

export interface Dashboard {
  projects: ProjectResponseEntity[];
  /** Admin: every lead. Sales: the leads assigned to them. Riyadh days. */
  leads: { today: number; thisWeek: number; new: number };
  /** The caller's own work. */
  mine: {
    openLeads: number;
    reservations: { count: number; value: number };
    completedSales: { count: number; value: number };
  };
  /** Admin only (null for Sales): the latest activity. */
  recentActivity: ActivityLogResponseEntity[] | null;
}

export interface DashboardResult {
  data: Dashboard;
}
