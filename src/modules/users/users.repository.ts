import { Injectable } from '@nestjs/common';
import { fn, col, Op, WhereOptions } from 'sequelize';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { UserRole } from 'src/common/Enums/user.enum';
import { DatabaseService } from 'src/database/database.service';
import { likeTerm } from 'src/shared/validator';
import { User, UserStats } from './users.interface';

export interface UserListFilters {
  role?: UserRole;
  isActive?: boolean;
  search?: string;
}

@Injectable()
export class UsersRepository {
  constructor(private readonly dbService: DatabaseService) {}

  private get models() {
    return this.dbService.getModels();
  }

  async getList(
    filters: UserListFilters,
    offset = 0,
    limit: number | undefined,
    orderBy = 'name',
    order: 'ASC' | 'DESC' = 'ASC',
  ): Promise<{ count: number; rows: User[] }> {
    const where: Record<string | symbol, unknown> = {};
    if (filters.role) where.role = filters.role;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    const term = filters.search ? likeTerm(filters.search) : '';
    if (term) {
      where[Op.or] = [
        { name: { [Op.like]: `%${term}%` } },
        { email: { [Op.like]: `%${term}%` } },
      ];
    }
    const { count, rows } = await this.models.userModel.findAndCountAll({
      where: where as WhereOptions,
      order: [
        [orderBy, order],
        ['id', 'ASC'],
      ],
      offset,
      limit,
    });
    return { count, rows: rows.map((r) => r.toJSON()) };
  }

  /**
   * Leads assigned, open reservations, completed sales and their value, per
   * user, in three grouped queries however many users are listed.
   */
  async statsFor(userIds: number[]): Promise<Map<number, UserStats>> {
    const stats = new Map<number, UserStats>(
      userIds.map((id) => [
        id,
        {
          leadsAssigned: 0,
          openReservations: 0,
          completedSales: 0,
          completedSalesValue: 0,
        },
      ]),
    );
    if (!userIds.length) return stats;

    const leads = (await this.models.leadModel.findAll({
      attributes: ['assignedToId', [fn('COUNT', col('id')), 'count']],
      where: { assignedToId: { [Op.in]: userIds } },
      group: ['assignedToId'],
      raw: true,
    })) as unknown as { assignedToId: number; count: number | string }[];
    for (const row of leads) {
      stats.get(Number(row.assignedToId))!.leadsAssigned = Number(row.count);
    }

    const sales = (await this.models.saleModel.findAll({
      attributes: [
        'salespersonId',
        'status',
        [fn('COUNT', col('id')), 'count'],
        [fn('SUM', col('agreedPrice')), 'value'],
      ],
      where: {
        salespersonId: { [Op.in]: userIds },
        status: { [Op.in]: [SaleStatus.RESERVED, SaleStatus.COMPLETED] },
      },
      group: ['salespersonId', 'status'],
      raw: true,
    })) as unknown as {
      salespersonId: number;
      status: SaleStatus;
      count: number | string;
      value: number | string | null;
    }[];
    for (const row of sales) {
      const s = stats.get(Number(row.salespersonId))!;
      if (row.status === SaleStatus.RESERVED) {
        s.openReservations = Number(row.count);
      } else {
        s.completedSales = Number(row.count);
        s.completedSalesValue = row.value ?? 0;
      }
    }
    return stats;
  }

  async findById(id: number) {
    return this.models.userModel.findByPk(id);
  }

  async findByEmail(email: string) {
    return this.models.userModel.findOne({ where: { email }, paranoid: false });
  }

  async create(data: {
    name: string;
    email: string;
    phone: string | null;
    role: UserRole;
    password: string;
  }) {
    return this.models.userModel.create({
      ...data,
      isActive: true,
      mustChangePassword: true,
    });
  }

  /** Leads assigned to a user and sales where they are the salesperson (deleted ones aside). */
  async recordCounts(
    userId: number,
  ): Promise<{ leads: number; sales: number }> {
    const [leads, sales] = await Promise.all([
      this.models.leadModel.count({ where: { assignedToId: userId } }),
      this.models.saleModel.count({ where: { salespersonId: userId } }),
    ]);
    return { leads, sales };
  }

  /** Soft delete (paranoid). */
  async softDelete(userId: number): Promise<void> {
    await this.models.userModel.destroy({ where: { id: userId } });
  }

  /** Ends every live session of a user; their tokens stop working at once. */
  async revokeSessions(userId: number): Promise<number> {
    const [count] = await this.models.userSessionModel.update(
      { revokedAt: new Date() },
      { where: { userId, revokedAt: { [Op.is]: null } } },
    );
    return count;
  }
}
