import { PaginationParams } from 'src/shared/api.interfaces';

/** JSON columns come back parsed on most engines; a string is parsed here. */
const json = (value: unknown) => {
  if (typeof value !== 'string') return value ?? null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

export class ActivityLogResponseEntity {
  id: number;
  actorId: number | null;
  actorRole: string;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: number;
  /** metadata.label: 'قطعة 56', a name, a buyer. Null on rows from before labels. */
  entityLabel: string | null;
  projectId: number | null;
  description: string;
  changes: Record<string, { from: any; to: any }> | null;
  metadata: Record<string, any> | null;
  createdAt: Date;

  constructor(row: any) {
    this.id = row.id;
    this.actorId = row.actorId ?? null;
    this.actorRole = row.actorRole;
    this.actorName = row.actorName ?? null;
    this.action = row.action;
    this.entityType = row.entityType;
    this.entityId = row.entityId;
    this.projectId = row.projectId ?? null;
    this.description = row.description;
    this.changes = json(row.changes);
    this.metadata = json(row.metadata);
    const label = (this.metadata as { label?: unknown } | null)?.label;
    this.entityLabel = typeof label === 'string' ? label : null;
    this.createdAt = row.createdAt;
  }
}

export interface GetActivityLogsResult {
  data: Omit<PaginationParams, 'search' | 'orderBy'> & {
    activityLogs: ActivityLogResponseEntity[];
  };
}
