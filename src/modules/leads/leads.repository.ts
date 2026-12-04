import { Injectable } from '@nestjs/common';
import { col, fn, Op, Transaction, WhereOptions } from 'sequelize';
import { LeadSource, LeadStatus } from 'src/common/Enums/lead.enum';
import { DatabaseService } from 'src/database/database.service';
import { likeTerm } from 'src/shared/validator';
import { LeadRow } from './leads.interface';

export interface LeadListFilters {
  status?: LeadStatus;
  source?: LeadSource;
  /** -1 matches nothing (an unknown project slug). */
  projectId?: number;
  /** null = unassigned only. */
  assignedToId?: number | null;
  search?: string;
}

@Injectable()
export class LeadsRepository {
  constructor(private readonly dbService: DatabaseService) {}

  private get models() {
    return this.dbService.getModels();
  }

  private get includes() {
    const { projectModel, userModel } = this.models;
    return [
      {
        model: projectModel,
        as: 'project',
        attributes: ['id', 'slug', 'name'],
      },
      {
        model: userModel,
        as: 'assignedTo',
        attributes: ['id', 'name'],
        paranoid: false,
      },
    ];
  }

  /**
   * Leads from this mobile since `since`, soft-deleted ones included: deleting
   * a lead must not give a flooding number its budget back. Anonymised leads
   * no longer carry the number, so they don't count.
   */
  async countByMobileSince(mobile: string, since: Date): Promise<number> {
    return this.models.leadModel.count({
      where: {
        mobile,
        createdAt: { [Op.gte]: since },
        anonymisedAt: { [Op.is]: null },
      },
      paranoid: false,
    });
  }

  async create(data: Partial<LeadRow>, transaction?: Transaction) {
    return this.models.leadModel.create(data, { transaction });
  }

  async getList(
    filters: LeadListFilters,
    offset = 0,
    limit: number | undefined,
    orderBy = 'createdAt',
    order: 'ASC' | 'DESC' = 'DESC',
  ): Promise<{ count: number; rows: LeadRow[] }> {
    const where: Record<string | symbol, unknown> = {};
    if (filters.status) where.status = filters.status;
    if (filters.source) where.source = filters.source;
    if (filters.projectId !== undefined) where.projectId = filters.projectId;
    if (filters.assignedToId !== undefined) {
      where.assignedToId =
        filters.assignedToId === null
          ? { [Op.is]: null }
          : filters.assignedToId;
    }
    const term = filters.search ? likeTerm(filters.search) : '';
    if (term) {
      where[Op.or] = [
        { name: { [Op.like]: `%${term}%` } },
        { mobile: { [Op.like]: `%${term}%` } },
        { plotText: { [Op.like]: `%${term}%` } },
      ];
    }
    const { count, rows } = await this.models.leadModel.findAndCountAll({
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
    return { count, rows: rows.map((r) => r.toJSON<LeadRow>()) };
  }

  /** How many leads (soft-deleted and anonymised ones aside) carry each mobile. */
  async countsByMobile(mobiles: string[]): Promise<Map<string, number>> {
    const unique = [...new Set(mobiles)].filter((m) => m !== '');
    if (!unique.length) return new Map();
    const rows = (await this.models.leadModel.findAll({
      attributes: ['mobile', [fn('COUNT', col('id')), 'count']],
      where: { mobile: { [Op.in]: unique }, anonymisedAt: { [Op.is]: null } },
      group: ['mobile'],
      raw: true,
    })) as unknown as { mobile: string; count: number | string }[];
    return new Map(rows.map((r) => [r.mobile, Number(r.count)]));
  }

  async findById(
    id: number,
    withNotes = false,
    includeDeleted = false,
  ): Promise<LeadRow | null> {
    const { leadNoteModel, userModel } = this.models;
    const row = await this.models.leadModel.findByPk(id, {
      paranoid: !includeDeleted,
      include: [
        ...this.includes,
        ...(withNotes
          ? [
              {
                model: leadNoteModel,
                as: 'notes',
                include: [
                  {
                    model: userModel,
                    as: 'author',
                    attributes: ['id', 'name'],
                    paranoid: false,
                  },
                ],
              },
            ]
          : []),
      ],
      order: withNotes
        ? [[{ model: leadNoteModel, as: 'notes' }, 'createdAt', 'DESC']]
        : undefined,
    });
    return row ? row.toJSON<LeadRow>() : null;
  }

  async update(
    id: number,
    patch: Partial<LeadRow>,
    transaction?: Transaction,
  ): Promise<void> {
    await this.models.leadModel.update(patch, {
      where: { id },
      transaction,
      // Anonymising also reaches soft-deleted leads.
      paranoid: false,
    });
  }

  /** Soft delete (paranoid): the row stays for the figures it is part of. */
  async softDelete(id: number): Promise<void> {
    await this.models.leadModel.destroy({ where: { id } });
  }

  /** Removes a lead's notes for good (anonymising). */
  async deleteNotes(leadId: number, transaction?: Transaction) {
    return this.models.leadNoteModel.destroy({
      where: { leadId },
      transaction,
    });
  }

  async addNote(leadId: number, authorId: number, body: string) {
    return this.models.leadNoteModel.create({ leadId, authorId, body });
  }
}
