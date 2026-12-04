import { Injectable } from '@nestjs/common';
import { Op, Transaction, WhereOptions } from 'sequelize';
import { ActivityEntityType } from 'src/common/Enums/activity-log.enum';
import { PlotSale, PlotStatus, PlotUse } from 'src/common/Enums/plot.enum';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { halalasOf } from 'src/common/utils/money';
import { DatabaseService } from 'src/database/database.service';
import { RuleBlock } from './plots.helper';
import { OpenSaleRef, PlotRow } from './plots.interface';

export interface PlotListFilters {
  /** Plot ids. */
  ids?: number[];
  block?: number;
  status?: PlotStatus;
  use?: PlotUse;
  sale?: PlotSale;
  areaMin?: number;
  areaMax?: number;
  /** Halalas. */
  priceMin?: number;
  /** Halalas. */
  priceMax?: number;
  /** A plot number. */
  search?: string;
}

const blockAttributes = ['id', 'no', 'wholeSale'];

@Injectable()
export class PlotsRepository {
  constructor(private readonly dbService: DatabaseService) {}

  private get models() {
    return this.dbService.getModels();
  }

  async getList(
    projectId: number,
    filters: PlotListFilters,
    offset = 0,
    limit: number | undefined,
    orderBy = 'no',
    order: 'ASC' | 'DESC' = 'ASC',
  ): Promise<{ count: number; rows: PlotRow[] }> {
    const { plotModel, blockModel } = this.models;
    const where: Record<string | symbol, unknown> = { projectId };
    if (filters.ids) where.id = { [Op.in]: [...new Set(filters.ids)] };
    if (filters.status) where.status = filters.status;
    if (filters.use) where.use = filters.use;
    if (filters.sale) where.sale = filters.sale;
    const range = (min?: number, max?: number) => ({
      ...(min !== undefined && { [Op.gte]: min }),
      ...(max !== undefined && { [Op.lte]: max }),
    });
    if (filters.areaMin !== undefined || filters.areaMax !== undefined) {
      where.area = range(filters.areaMin, filters.areaMax);
    }
    if (filters.priceMin !== undefined || filters.priceMax !== undefined) {
      where.price = range(filters.priceMin, filters.priceMax);
    }
    if (filters.search?.trim()) {
      const no = Number(filters.search.trim());
      // Search is by plot number; anything else matches nothing.
      where.no = Number.isInteger(no) ? no : -1;
    }

    const sort: any[] =
      orderBy === 'block'
        ? [
            [{ model: blockModel, as: 'block' }, 'no', order],
            ['no', 'ASC'],
          ]
        : [[orderBy, order], ...(orderBy === 'no' ? [] : [['no', 'ASC']])];

    const { count, rows } = await plotModel.findAndCountAll({
      where: where as WhereOptions,
      include: [
        {
          model: blockModel,
          as: 'block',
          attributes: blockAttributes,
          required: filters.block !== undefined,
          ...(filters.block !== undefined && { where: { no: filters.block } }),
        },
      ],
      order: sort,
      offset,
      limit,
      distinct: true,
    });
    return { count, rows: rows.map((r) => r.toJSON<PlotRow>()) };
  }

  async findById(id: number): Promise<PlotRow | null> {
    const row = await this.models.plotModel.findByPk(id, {
      include: [
        {
          model: this.models.blockModel,
          as: 'block',
          attributes: blockAttributes,
        },
      ],
    });
    return row ? row.toJSON<PlotRow>() : null;
  }

  /** Plots with their blocks, for responses after a change. */
  async findByIds(ids: number[]): Promise<PlotRow[]> {
    if (!ids.length) return [];
    const rows = await this.models.plotModel.findAll({
      where: { id: { [Op.in]: ids } },
      include: [
        {
          model: this.models.blockModel,
          as: 'block',
          attributes: blockAttributes,
        },
      ],
      order: [['no', 'ASC']],
    });
    return rows.map((r) => r.toJSON<PlotRow>());
  }

  /**
   * Plots to change, read for update. No include: PostgreSQL refuses FOR
   * UPDATE on the nullable side of an outer join. On SQLite the lock is a
   * no-op (the database takes a write lock for the whole transaction
   * instead); callers still guard with conditional updates.
   */
  async lockPlots(
    where: WhereOptions,
    transaction: Transaction,
  ): Promise<PlotRow[]> {
    const rows = await this.models.plotModel.findAll({
      where,
      order: [['no', 'ASC']],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    return rows.map((r) => r.toJSON<PlotRow>());
  }

  async blocksByIds(
    ids: number[],
    transaction?: Transaction,
  ): Promise<RuleBlock[]> {
    if (!ids.length) return [];
    const rows = await this.models.blockModel.findAll({
      where: { id: { [Op.in]: ids } },
      transaction,
    });
    return rows.map((b) => ({
      id: b.id,
      no: b.no,
      wholeSale: Boolean(b.wholeSale),
      price: halalasOf(b.price),
    }));
  }

  /**
   * Every plot of the blocks sold whole among `blockIds` (or whose plots are
   * sold with the block), locked, so a change can be checked against the
   * whole block.
   */
  async lockWholeBlockMembers(
    blocks: RuleBlock[],
    blockIdsWithBlockSale: number[],
    transaction: Transaction,
  ): Promise<PlotRow[]> {
    const ids = [
      ...new Set([
        ...blocks.filter((b) => b.wholeSale).map((b) => b.id),
        ...blockIdsWithBlockSale,
      ]),
    ];
    if (!ids.length) return [];
    return this.lockPlots({ blockId: { [Op.in]: ids } }, transaction);
  }

  /** Of these plots, the ones an open (reserved) sale holds, with that sale. */
  async openSalesHolding(
    plotIds: number[],
    transaction?: Transaction,
  ): Promise<{ plotId: number; saleId: number }[]> {
    if (!plotIds.length) return [];
    const rows = await this.models.salePlotModel.findAll({
      attributes: ['plotId', 'saleId'],
      where: { plotId: { [Op.in]: plotIds } },
      include: [
        {
          model: this.models.saleModel,
          as: 'sale',
          attributes: [],
          where: { status: SaleStatus.RESERVED },
          required: true,
        },
      ],
      transaction,
    });
    return rows.map((r) => ({ plotId: r.plotId, saleId: r.saleId }));
  }

  async openSaleFor(plotId: number): Promise<OpenSaleRef | null> {
    const row = await this.models.salePlotModel.findOne({
      where: { plotId },
      include: [
        {
          model: this.models.saleModel,
          as: 'sale',
          attributes: ['id', 'status', 'salespersonId', 'reservedAt'],
          where: { status: SaleStatus.RESERVED },
          required: true,
        },
      ],
    });
    const sale = row?.toJSON()?.sale;
    return sale
      ? {
          id: sale.id,
          status: sale.status,
          salespersonId: sale.salespersonId,
          reservedAt: sale.reservedAt,
        }
      : null;
  }

  async history(plotId: number, limit: number) {
    const rows = await this.models.activityLogModel.findAll({
      where: { entityType: ActivityEntityType.PLOT, entityId: plotId },
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
    });
    return rows.map((r) => r.toJSON());
  }

  async blockIdByNo(projectId: number, no: number): Promise<number | null> {
    const block = await this.models.blockModel.findOne({
      where: { projectId, no },
      attributes: ['id'],
    });
    return block?.id ?? null;
  }

  /** One UPDATE per distinct value, so a bulk change of one value is one statement. */
  async savePlotChanges(
    changes: { id: number; price?: number | null; status?: PlotStatus }[],
    transaction: Transaction,
  ): Promise<void> {
    const groups = new Map<string, { patch: object; ids: number[] }>();
    for (const { id, ...patch } of changes) {
      const key = JSON.stringify(patch);
      const group = groups.get(key) ?? { patch, ids: [] };
      group.ids.push(id);
      groups.set(key, group);
    }
    for (const { patch, ids } of groups.values()) {
      await this.models.plotModel.update(patch, {
        where: { id: { [Op.in]: ids } },
        transaction,
      });
    }
  }

  async saveBlockPrice(
    blockId: number,
    price: number | null,
    transaction?: Transaction,
  ): Promise<void> {
    await this.models.blockModel.update(
      { price },
      { where: { id: blockId }, transaction },
    );
  }
}
