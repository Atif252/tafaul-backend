import { Injectable, Logger } from '@nestjs/common';
import { Op, Transaction, WhereOptions } from 'sequelize';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/common/Enums/activity-log.enum';
import { DatabaseService } from 'src/database/database.service';

export interface CreateActivityLogDto {
  actorId: number | null;
  actorRole: string;
  actorName: string | null;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId: number;
  projectId: number | null;
  description: string;
  changes?: Record<string, { from: any; to: any }> | null;
  metadata?: Record<string, any> | null;
}

export interface ActivityLogFilters {
  actorId?: number;
  action?: ActivityAction;
  entityType?: ActivityEntityType;
  entityId?: number;
  projectId?: number;
  startDate?: Date;
  endDate?: Date;
}

@Injectable()
export class ActivityLogRepository {
  private readonly logger = new Logger(ActivityLogRepository.name);

  constructor(private readonly dbService: DatabaseService) {}

  private get model() {
    return this.dbService.getModels().activityLogModel;
  }

  private toRow(data: CreateActivityLogDto) {
    return {
      actorId: data.actorId,
      actorRole: data.actorRole,
      actorName: data.actorName,
      action: data.action,
      entityType: data.entityType,
      entityId: data.entityId,
      projectId: data.projectId,
      description: data.description.slice(0, 500),
      changes: data.changes ?? null,
      metadata: data.metadata ?? null,
    };
  }

  async create(data: CreateActivityLogDto) {
    try {
      const log = await this.model.create(this.toRow(data));
      return log.toJSON();
    } catch (error) {
      this.logger.error('Failed to create activity log:', error);
      return null;
    }
  }

  /** Many rows in ONE insert (e.g. a bulk price change on a whole block). */
  async createMany(list: CreateActivityLogDto[]): Promise<number> {
    if (!list.length) return 0;
    try {
      const rows = await this.model.bulkCreate(
        list.map((data) => this.toRow(data)),
      );
      return rows.length;
    } catch (error) {
      this.logger.error('Failed to bulk-create activity logs:', error);
      return 0;
    }
  }

  /**
   * Removes personal data from every row about one record (anonymising a
   * lead): sets metadata.label, blanks the given fields in `changes`, and
   * replaces the given words in descriptions. Row by row so it runs the same
   * on every engine (JSON update functions differ). Returns rows changed.
   */
  async scrubEntity(
    entityType: ActivityEntityType,
    entityId: number,
    scrub: {
      label: string;
      blankFields: string[];
      replace: Map<string, string>;
    },
    transaction?: Transaction,
  ): Promise<number> {
    const rows = await this.model.findAll({
      where: { entityType, entityId },
      transaction,
    });
    const parse = (value: unknown) =>
      typeof value === 'string' ? JSON.parse(value) : value;
    for (const row of rows) {
      const metadata = { ...(parse(row.metadata) ?? {}), label: scrub.label };
      let changes = parse(row.changes);
      if (changes && typeof changes === 'object') {
        changes = { ...changes };
        for (const field of scrub.blankFields) {
          if (changes[field]) changes[field] = { from: null, to: null };
        }
      }
      let description = row.description;
      for (const [word, replacement] of scrub.replace) {
        if (word) description = description.split(word).join(replacement);
      }
      await row.update({ metadata, changes, description }, { transaction });
    }
    return rows.length;
  }

  async findAll(
    filters: ActivityLogFilters,
    offset = 0,
    limit = 20,
    order: 'ASC' | 'DESC' = 'DESC',
  ): Promise<{ count: number; rows: any[] }> {
    const { count, rows } = await this.model.findAndCountAll({
      where: this.buildWhereClause(filters),
      order: [
        ['createdAt', order],
        ['id', order],
      ],
      offset,
      limit,
    });
    return { count, rows: rows.map((r) => r.toJSON()) };
  }

  private buildWhereClause(filters: ActivityLogFilters): WhereOptions {
    const where: Record<string | symbol, unknown> = {};
    if (filters.actorId) where.actorId = filters.actorId;
    if (filters.action) where.action = filters.action;
    if (filters.entityType) where.entityType = filters.entityType;
    if (filters.entityId) where.entityId = filters.entityId;
    if (filters.projectId) where.projectId = filters.projectId;
    if (filters.startDate || filters.endDate) {
      where.createdAt = {
        ...(filters.startDate && { [Op.gte]: filters.startDate }),
        ...(filters.endDate && { [Op.lte]: filters.endDate }),
      };
    }
    return where;
  }
}
