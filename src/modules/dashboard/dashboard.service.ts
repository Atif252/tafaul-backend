import { Injectable } from '@nestjs/common';
import { col, fn, Op } from 'sequelize';
import { LeadStatus, OPEN_LEAD_STATUSES } from 'src/common/Enums/lead.enum';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { UserRole } from 'src/common/Enums/user.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { toRiyals } from 'src/common/utils/money';
import { riyadhDayStart, riyadhWeekStart } from 'src/common/utils/riyadh-time';
import { DatabaseService } from 'src/database/database.service';
import { ActivityLogResponseEntity } from '../activity-log/activity-log.interface';
import { ActivityLogService } from '../activity-log/activity-log.service';
import { ProjectResponseEntity } from '../projects/projects.interface';
import { ProjectsService } from '../projects/projects.service';
import { Dashboard } from './dashboard.interface';

const RECENT_ACTIVITY = 15;

@Injectable()
export class DashboardService {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly activityLogService: ActivityLogService,
    private readonly dbService: DatabaseService,
  ) {}

  async forUser(actor: AuthUser, now = new Date()): Promise<Dashboard> {
    const { leadModel, saleModel } = this.dbService.getModels();
    const isAdmin = actor.role === UserRole.ADMIN;
    const scope = isAdmin ? {} : { assignedToId: actor.id };

    const salesFigures = async (status: SaleStatus) => {
      const [row] = (await saleModel.findAll({
        attributes: [
          [fn('COUNT', col('id')), 'count'],
          [fn('SUM', col('agreedPrice')), 'value'],
        ],
        where: { salespersonId: actor.id, status },
        raw: true,
      })) as unknown as { count: number | string; value: unknown }[];
      return {
        count: Number(row?.count ?? 0),
        value: toRiyals(row?.value) ?? 0,
      };
    };

    const [summaries, today, thisWeek, fresh, openLeads, reserved, completed] =
      await Promise.all([
        this.projectsService.summaries(),
        leadModel.count({
          where: { ...scope, createdAt: { [Op.gte]: riyadhDayStart(now) } },
        }),
        leadModel.count({
          where: { ...scope, createdAt: { [Op.gte]: riyadhWeekStart(now) } },
        }),
        leadModel.count({ where: { ...scope, status: LeadStatus.NEW } }),
        leadModel.count({
          where: {
            assignedToId: actor.id,
            status: { [Op.in]: OPEN_LEAD_STATUSES },
          },
        }),
        salesFigures(SaleStatus.RESERVED),
        salesFigures(SaleStatus.COMPLETED),
      ]);

    let recentActivity: ActivityLogResponseEntity[] | null = null;
    if (isAdmin) {
      const { rows } = await this.activityLogService.findAll(
        {},
        0,
        RECENT_ACTIVITY,
        'DESC',
      );
      recentActivity = rows.map((row) => new ActivityLogResponseEntity(row));
    }

    return {
      projects: summaries.map((s) => new ProjectResponseEntity(s)),
      leads: { today, thisWeek, new: fresh },
      mine: { openLeads, reservations: reserved, completedSales: completed },
      recentActivity,
    };
  }
}
