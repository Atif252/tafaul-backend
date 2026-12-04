import { Injectable, Logger } from '@nestjs/common';
import { Transaction } from 'sequelize';
import {
  ActivityAction,
  ActivityEntityType,
  SYSTEM_ACTOR_ROLE,
} from 'src/common/Enums/activity-log.enum';
import {
  ActivityLogFilters,
  ActivityLogRepository,
} from './activity-log.repository';

/** Who did it: the signed-in staff member, or null for the public form. */
export interface ActivityActor {
  id: number;
  role: string;
  name?: string | null;
}

export interface LogActivityParams {
  actorId: number | null;
  actorRole: string;
  actorName?: string | null;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId: number;
  /**
   * A human label for the record: 'قطعة N', 'بلك N', a lead's or staff
   * member's name, a sale's buyer. Stored as metadata.label and returned as
   * entityLabel (activity-log.labels.ts).
   */
  label: string;
  projectId?: number | null;
  description: string;
  changes?: Record<string, { from: any; to: any }> | null;
  metadata?: Record<string, any> | null;
}

@Injectable()
export class ActivityLogService {
  private readonly logger = new Logger(ActivityLogService.name);

  // In-memory counter of failed log writes, keyed by action. Reset on process
  // restart; a sign in the logs, not a metrics pipeline.
  private readonly failureCounts = new Map<string, number>();

  constructor(private readonly activityLogRepo: ActivityLogRepository) {}

  /** The actor fields of a log row, for a signed-in user or the system. */
  static actorFields(actor: ActivityActor | null) {
    return actor
      ? {
          actorId: actor.id,
          actorRole: actor.role,
          actorName: actor.name ?? null,
        }
      : { actorId: null, actorRole: SYSTEM_ACTOR_ROLE, actorName: 'System' };
  }

  /**
   * Core logging method. Returns null when the write failed (the repository
   * logs it). Request paths use safeLog() instead.
   */
  async log(params: LogActivityParams) {
    return this.activityLogRepo.create({
      actorId: params.actorId,
      actorRole: params.actorRole,
      actorName: params.actorName ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      projectId: params.projectId ?? null,
      description: params.description,
      changes: params.changes ?? null,
      metadata: ActivityLogService.withLabel(params),
    });
  }

  /** The row's metadata with its label folded in. */
  static withLabel(params: LogActivityParams): Record<string, any> {
    return { ...(params.metadata ?? {}), label: params.label };
  }

  /**
   * Safe wrapper over log(): swallows DB errors, bumps a failure counter, and
   * never throws. Use this from request paths so an activity-log outage can't
   * take down the caller.
   */
  async safeLog(params: LogActivityParams): Promise<void> {
    try {
      const res = await this.log(params);
      if (res === null) this.incFailureCounter(params.action);
    } catch (err) {
      this.logger.error(
        `Activity log failed: action=${params.action} entityType=${params.entityType} entityId=${params.entityId}`,
        err instanceof Error ? err.stack : String(err),
      );
      this.incFailureCounter(params.action);
    }
  }

  /**
   * Bulk variant: N rows in ONE insert. Never throws. Use when one action
   * produces many rows (a bulk price change, a whole block reserved).
   */
  async safeLogBulk(list: LogActivityParams[]): Promise<void> {
    if (!list || list.length === 0) return;
    try {
      const written = await this.activityLogRepo.createMany(
        list.map(({ label: _label, ...p }) => ({
          ...p,
          actorName: p.actorName ?? null,
          projectId: p.projectId ?? null,
          metadata: ActivityLogService.withLabel({ ...p, label: _label }),
        })),
      );
      if (written === 0) {
        for (const p of list) this.incFailureCounter(p.action);
      }
    } catch (err) {
      this.logger.error(
        `Bulk activity log failed (${list.length} rows)`,
        err instanceof Error ? err.stack : String(err),
      );
      for (const p of list) this.incFailureCounter(p.action);
    }
  }

  private incFailureCounter(action: ActivityAction) {
    this.failureCounts.set(action, (this.failureCounts.get(action) ?? 0) + 1);
  }

  getFailureCounts(): Record<string, number> {
    return Object.fromEntries(this.failureCounts.entries());
  }

  /**
   * Compute field-level diff between two plain objects.
   * Only includes fields that actually changed.
   *
   * Treats undefined / null / empty-string / whitespace-only strings as
   * equivalent so forms submitting `""` against a `null` DB value don't
   * produce noise-diffs like `{phone: {from: null, to: ""}}`.
   */
  static buildChanges(
    oldValues: Record<string, any>,
    newValues: Record<string, any>,
    trackedFields: string[],
  ): Record<string, { from: any; to: any }> | null {
    const normalize = (v: any) =>
      v === undefined ||
      v === null ||
      (typeof v === 'string' && v.trim() === '')
        ? null
        : v;

    const changes: Record<string, { from: any; to: any }> = {};

    for (const field of trackedFields) {
      const oldVal = normalize(oldValues[field]);
      const newVal = normalize(newValues[field]);

      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        changes[field] = { from: oldVal, to: newVal };
      }
    }

    return Object.keys(changes).length > 0 ? changes : null;
  }

  /** See ActivityLogRepository.scrubEntity. Part of the caller's transaction. */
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
    return this.activityLogRepo.scrubEntity(
      entityType,
      entityId,
      scrub,
      transaction,
    );
  }

  async findAll(
    filters: ActivityLogFilters,
    offset?: number,
    limit?: number,
    order?: 'ASC' | 'DESC',
  ) {
    return this.activityLogRepo.findAll(filters, offset, limit, order);
  }
}
