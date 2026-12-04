import { Injectable } from '@nestjs/common';
import { Op, Transaction, WhereOptions } from 'sequelize';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { DatabaseService } from 'src/database/database.service';
import { SaleRow } from './sales.interface';

export interface SaleListFilters {
  status?: SaleStatus;
  /** -1 matches nothing (an unknown project slug). */
  projectId?: number;
  salespersonId?: number;
  leadId?: number;
}

@Injectable()
export class SalesRepository {
  constructor(private readonly dbService: DatabaseService) {}

  private get models() {
    return this.dbService.getModels();
  }

  private get includes() {
    const {
      projectModel,
      leadModel,
      userModel,
      salePlotModel,
      plotModel,
      blockModel,
    } = this.models;
    return [
      {
        model: projectModel,
        as: 'project',
        attributes: ['id', 'slug', 'name'],
      },
      {
        model: leadModel,
        as: 'lead',
        attributes: ['id', 'name', 'mobile', 'status'],
        paranoid: false,
      },
      {
        model: userModel,
        as: 'salesperson',
        attributes: ['id', 'name'],
        paranoid: false,
      },
      {
        model: userModel,
        as: 'createdBy',
        attributes: ['id', 'name'],
        paranoid: false,
      },
      {
        model: salePlotModel,
        as: 'salePlots',
        attributes: ['plotId', 'listedPrice'],
        include: [
          {
            model: plotModel,
            as: 'plot',
            attributes: ['id', 'no', 'status'],
            include: [{ model: blockModel, as: 'block', attributes: ['no'] }],
          },
        ],
      },
    ];
  }

  async getList(
    filters: SaleListFilters,
    offset = 0,
    limit: number | undefined,
    orderBy = 'reservedAt',
    order: 'ASC' | 'DESC' = 'DESC',
  ): Promise<{ count: number; rows: SaleRow[] }> {
    const where: Record<string, unknown> = {};
    if (filters.status) where.status = filters.status;
    if (filters.projectId !== undefined) where.projectId = filters.projectId;
    if (filters.salespersonId !== undefined) {
      where.salespersonId = filters.salespersonId;
    }
    if (filters.leadId !== undefined) where.leadId = filters.leadId;
    const { count, rows } = await this.models.saleModel.findAndCountAll({
      where: where as WhereOptions,
      include: this.includes,
      order: [
        [orderBy, order],
        ['id', order],
      ],
      offset,
      limit,
      distinct: true,
    });
    return { count, rows: rows.map((r) => r.toJSON<SaleRow>()) };
  }

  async findById(id: number): Promise<SaleRow | null> {
    const row = await this.models.saleModel.findByPk(id, {
      include: this.includes,
    });
    return row ? row.toJSON<SaleRow>() : null;
  }

  /** The sale row alone, read for update inside a transition. */
  async lockSale(id: number, transaction: Transaction) {
    return this.models.saleModel.findByPk(id, {
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
  }

  async plotIdsOf(saleId: number, transaction?: Transaction) {
    const rows = await this.models.salePlotModel.findAll({
      attributes: ['plotId'],
      where: { saleId },
      transaction,
    });
    return rows.map((r) => r.plotId);
  }

  async createSale(
    data: {
      projectId: number;
      leadId: number | null;
      buyerName: string;
      buyerMobile: string;
      salespersonId: number;
      createdById: number;
      agreedPrice: number | null;
      reservedAt: Date;
    },
    plots: { plotId: number; listedPrice: number | null }[],
    transaction: Transaction,
  ) {
    const sale = await this.models.saleModel.create(
      { ...data, status: SaleStatus.RESERVED },
      { transaction },
    );
    await this.models.salePlotModel.bulkCreate(
      plots.map((p) => ({ saleId: sale.id, ...p })),
      { transaction },
    );
    return sale;
  }

  /**
   * Moves plots from one status to another, only where they still have the
   * expected status. Returns how many moved: fewer than asked means someone
   * else changed one first, and the caller rolls back. This is what stops a
   * double reservation on SQLite, where FOR UPDATE does nothing.
   */
  async movePlots(
    plotIds: number[],
    from: string,
    to: string,
    transaction: Transaction,
  ): Promise<number> {
    const [count] = await this.models.plotModel.update(
      { status: to },
      {
        where: { id: { [Op.in]: plotIds }, status: from },
        transaction,
      },
    );
    return count;
  }
}
