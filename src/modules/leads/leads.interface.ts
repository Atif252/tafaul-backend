import { LeadSource, LeadStatus } from 'src/common/Enums/lead.enum';
import { PaginationParams } from 'src/shared/api.interfaces';

export interface LeadRow {
  id: number;
  projectId: number | null;
  plotText: string | null;
  name: string;
  mobile: string;
  broker: string | null;
  consentText: string | null;
  source: LeadSource;
  status: LeadStatus;
  assignedToId: number | null;
  anonymisedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  project?: { id: number; slug: string; name: string } | null;
  assignedTo?: { id: number; name: string } | null;
  notes?: {
    id: number;
    body: string;
    createdAt: Date;
    author?: { id: number; name: string } | null;
  }[];
}

export class LeadNoteResponseEntity {
  id: number;
  body: string;
  author: { id: number; name: string } | null;
  createdAt: Date;

  constructor(note: NonNullable<LeadRow['notes']>[number]) {
    this.id = note.id;
    this.body = note.body;
    this.author = note.author
      ? { id: note.author.id, name: note.author.name }
      : null;
    this.createdAt = note.createdAt;
  }
}

export class LeadResponseEntity {
  id: number;
  name: string;
  /** Null once the lead is anonymised. */
  mobile: string | null;
  broker: string | null;
  plotText: string | null;
  source: LeadSource;
  status: LeadStatus;
  project: { id: number; slug: string; name: string } | null;
  assignedTo: { id: number; name: string } | null;
  /** Other leads with the same mobile number (0 = none). */
  duplicateMobileCount: number;
  /** When an Admin anonymised the lead; null otherwise. */
  anonymisedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;

  constructor(lead: LeadRow, sameMobileTotal: number) {
    this.id = lead.id;
    this.name = lead.name;
    this.mobile = lead.anonymisedAt || !lead.mobile ? null : lead.mobile;
    this.broker = lead.broker ?? null;
    this.plotText = lead.plotText ?? null;
    this.source = lead.source;
    this.status = lead.status;
    this.project = lead.project
      ? {
          id: lead.project.id,
          slug: lead.project.slug,
          name: lead.project.name,
        }
      : null;
    this.assignedTo = lead.assignedTo
      ? { id: lead.assignedTo.id, name: lead.assignedTo.name }
      : null;
    this.duplicateMobileCount = lead.anonymisedAt
      ? 0
      : Math.max(0, sameMobileTotal - 1);
    this.anonymisedAt = lead.anonymisedAt ?? null;
    this.createdAt = lead.createdAt;
    this.updatedAt = lead.updatedAt;
  }
}

export class LeadDetailResponseEntity extends LeadResponseEntity {
  consentText: string | null;
  notes: LeadNoteResponseEntity[];

  constructor(lead: LeadRow, sameMobileTotal: number) {
    super(lead, sameMobileTotal);
    this.consentText = lead.consentText ?? null;
    this.notes = (lead.notes ?? []).map((n) => new LeadNoteResponseEntity(n));
  }
}

export interface GetLeadsResult {
  data: Omit<PaginationParams, 'search' | 'startDate' | 'endDate'> & {
    leads: LeadResponseEntity[];
  };
}

export interface GetLeadResult {
  data: { lead: LeadDetailResponseEntity };
}

export interface PublicLeadResult {
  data: { id: number };
}
