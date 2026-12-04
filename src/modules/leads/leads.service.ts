import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/common/Enums/activity-log.enum';
import { LeadSource, LeadStatus } from 'src/common/Enums/lead.enum';
import { UserRole } from 'src/common/Enums/user.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import {
  assertOwnership,
  ownerScope,
} from 'src/common/ownership/ownership.util';
import { ConfigurationService } from 'src/configuration/configuration.service';
import { DatabaseService } from 'src/database/database.service';
import { ErrorCode } from 'src/shared/error-codes';
import { ANONYMISED_LEAD_NAME } from '../activity-log/activity-log.labels';
import { ActivityLogService } from '../activity-log/activity-log.service';
import { ProjectsService } from '../projects/projects.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { LeadsParamsDto } from './dto/leads-params.dto';
import { PublicLeadDto } from './dto/public-lead.dto';
import { INTEREST_WINDOW_MS, MAX_EXPORT_ROWS } from './leads.constants';
import { toCsv } from './leads.helper';
import { LeadRow } from './leads.interface';
import { LeadListFilters, LeadsRepository } from './leads.repository';

interface Paging {
  offset: number;
  limit?: number;
  orderBy: string;
  order: 'ASC' | 'DESC';
}

const leadNotFound = (leadId: number) =>
  new NotFoundException({
    code: ErrorCode.LeadNotFound,
    message: 'Lead not found',
    details: { leadId },
  });

@Injectable()
export class LeadsService {
  constructor(
    private readonly leadsRepo: LeadsRepository,
    private readonly projectsService: ProjectsService,
    private readonly dbService: DatabaseService,
    private readonly configService: ConfigurationService,
    private readonly activityLogService: ActivityLogService,
  ) {}

  /**
   * POST /public/leads: the site's interest form.
   *
   * - A filled honeypot (`website`) gets the same 201 a person gets, so a bot
   *   learns nothing, and nothing is saved. The id is 0.
   * - At most INTEREST_LIMIT_PER_HOUR leads per mobile in a rolling hour; the
   *   next one is a 429 RATE_LIMITED.
   * - `project` is kept only when it is a known project slug.
   */
  async createFromForm(dto: PublicLeadDto): Promise<{ id: number }> {
    if (dto.website && dto.website.trim() !== '') return { id: 0 };

    const since = new Date(Date.now() - INTEREST_WINDOW_MS);
    const recent = await this.leadsRepo.countByMobileSince(dto.mobile, since);
    if (recent >= this.configService.interestLimitPerHour) {
      throw new HttpException(
        {
          code: ErrorCode.RateLimited,
          message:
            'Too many registrations for this mobile number. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const project = dto.project
      ? await this.projectsService.findBySlug(dto.project)
      : null;
    const lead = await this.leadsRepo.create({
      projectId: project?.id ?? null,
      plotText: dto.plot ?? null,
      name: dto.name,
      mobile: dto.mobile,
      broker: dto.broker ?? null,
      consentText: dto.consentText,
      source: LeadSource.FORM,
      status: LeadStatus.NEW,
      assignedToId: null,
    });

    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(null),
      action: ActivityAction.LEAD_CREATED,
      entityType: ActivityEntityType.LEAD,
      entityId: lead.id,
      label: lead.name,
      projectId: project?.id ?? null,
      description: `New lead from the website: ${lead.name}`,
      metadata: {
        source: LeadSource.FORM,
        ...(project && { projectSlug: project.slug }),
      },
    });
    return { id: lead.id };
  }

  /** The list filters a caller is held to (Sales: their own leads only). */
  private async filtersFor(
    actor: AuthUser,
    query: LeadsParamsDto,
  ): Promise<LeadListFilters> {
    let projectId: number | undefined;
    if (query.projectSlug) {
      projectId =
        (await this.projectsService.findBySlug(query.projectSlug))?.id ?? -1;
    }
    const requested =
      query.assignedToId === undefined
        ? undefined
        : query.assignedToId === 0
          ? null
          : query.assignedToId;
    return {
      status: query.status,
      source: query.source,
      projectId,
      assignedToId: ownerScope(actor, requested),
      search: query.search,
    };
  }

  async list(actor: AuthUser, query: LeadsParamsDto, paging: Paging) {
    const { count, rows } = await this.leadsRepo.getList(
      await this.filtersFor(actor, query),
      paging.offset,
      paging.limit,
      paging.orderBy,
      paging.order,
    );
    const counts = await this.leadsRepo.countsByMobile(
      rows.map((r) => r.mobile),
    );
    return {
      count,
      rows: rows.map((lead) => ({
        lead,
        sameMobile: counts.get(lead.mobile) ?? 1,
      })),
    };
  }

  /** A lead the caller may see (Sales: assigned to them), or 404/403. */
  async getOwned(actor: AuthUser, id: number, withNotes = false) {
    const lead = await this.leadsRepo.findById(id, withNotes);
    if (!lead) throw leadNotFound(id);
    assertOwnership({
      role: actor.role,
      actorId: actor.id,
      record: { ownerId: lead.assignedToId },
      context: `lead #${id}`,
    });
    return lead;
  }

  async findOne(actor: AuthUser, id: number) {
    const lead = await this.getOwned(actor, id, true);
    const counts = await this.leadsRepo.countsByMobile([lead.mobile]);
    return { lead, sameMobile: counts.get(lead.mobile) ?? 1 };
  }

  /** POST /leads: typed in by staff. A Sales user's lead is theirs. */
  async createManual(actor: AuthUser, dto: CreateLeadDto) {
    let assignedToId: number | null;
    if (actor.role === UserRole.ADMIN) {
      assignedToId = dto.assignedToId ?? null;
      if (assignedToId !== null) await this.assertAssignable(assignedToId);
    } else {
      if (dto.assignedToId !== undefined && dto.assignedToId !== actor.id) {
        throw new ForbiddenException({
          code: ErrorCode.Forbidden,
          message: 'Only an admin can assign a lead to someone else.',
        });
      }
      assignedToId = actor.id;
    }
    const project = dto.projectSlug
      ? await this.projectsService.getBySlug(dto.projectSlug)
      : null;

    const lead = await this.leadsRepo.create({
      projectId: project?.id ?? null,
      plotText: dto.plotText ?? null,
      name: dto.name,
      mobile: dto.mobile,
      broker: dto.broker ?? null,
      consentText: null,
      source: LeadSource.MANUAL,
      status: LeadStatus.NEW,
      assignedToId,
    });
    if (dto.note) await this.leadsRepo.addNote(lead.id, actor.id, dto.note);

    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(actor),
      action: ActivityAction.LEAD_CREATED,
      entityType: ActivityEntityType.LEAD,
      entityId: lead.id,
      label: lead.name,
      projectId: project?.id ?? null,
      description: `${actor.name} added the lead ${lead.name}`,
      metadata: {
        source: LeadSource.MANUAL,
        assignedToId,
        ...(project && { projectSlug: project.slug }),
      },
    });
    return this.findOne(actor, lead.id);
  }

  async assign(actor: AuthUser, id: number, assignedToId: number | null) {
    const lead = await this.leadsRepo.findById(id);
    if (!lead) throw leadNotFound(id);
    let assigneeName: string | null = null;
    if (assignedToId !== null) {
      assigneeName = (await this.assertAssignable(assignedToId)).name;
    }
    if (lead.assignedToId !== assignedToId) {
      await this.leadsRepo.update(id, { assignedToId });
      void this.activityLogService.safeLog({
        ...ActivityLogService.actorFields(actor),
        action: ActivityAction.LEAD_ASSIGNED,
        entityType: ActivityEntityType.LEAD,
        entityId: id,
        label: lead.name,
        projectId: lead.projectId,
        description: assigneeName
          ? `${actor.name} assigned the lead ${lead.name} to ${assigneeName}`
          : `${actor.name} unassigned the lead ${lead.name}`,
        changes: {
          assignedToId: { from: lead.assignedToId, to: assignedToId },
        },
        metadata: this.projectMeta(lead),
      });
    }
    return this.findOne(actor, id);
  }

  async setStatus(actor: AuthUser, id: number, status: LeadStatus) {
    const lead = await this.getOwned(actor, id);
    if (lead.status !== status) {
      await this.leadsRepo.update(id, { status });
      void this.activityLogService.safeLog({
        ...ActivityLogService.actorFields(actor),
        action: ActivityAction.LEAD_STATUS_CHANGED,
        entityType: ActivityEntityType.LEAD,
        entityId: id,
        label: lead.name,
        projectId: lead.projectId,
        description: `${actor.name} moved the lead ${lead.name} from ${lead.status} to ${status}`,
        changes: { status: { from: lead.status, to: status } },
        metadata: this.projectMeta(lead),
      });
    }
    return this.findOne(actor, id);
  }

  async addNote(actor: AuthUser, id: number, body: string) {
    const lead = await this.getOwned(actor, id);
    const note = await this.leadsRepo.addNote(id, actor.id, body);
    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(actor),
      action: ActivityAction.LEAD_NOTE_ADDED,
      entityType: ActivityEntityType.LEAD,
      entityId: id,
      label: lead.name,
      projectId: lead.projectId,
      description: `${actor.name} added a note to the lead ${lead.name}`,
      metadata: { noteId: note.id, ...this.projectMeta(lead) },
    });
    return this.findOne(actor, id);
  }

  /** DELETE /leads/:id (Admin): soft delete. The row stays for the figures. */
  async remove(actor: AuthUser, id: number): Promise<void> {
    const lead = await this.leadsRepo.findById(id);
    if (!lead) throw leadNotFound(id);
    await this.leadsRepo.softDelete(id);
    void this.activityLogService.safeLog({
      ...ActivityLogService.actorFields(actor),
      action: ActivityAction.LEAD_DELETED,
      entityType: ActivityEntityType.LEAD,
      entityId: id,
      label: lead.name,
      projectId: lead.projectId,
      description: `${actor.name} deleted the lead ${lead.name}`,
      metadata: this.projectMeta(lead),
    });
  }

  /**
   * PATCH /leads/:id/anonymise (Admin): the person's data goes, the lead's
   * place in the figures stays. Name → placeholder; mobile, broker and plot
   * text cleared; notes deleted; and the lead's earlier activity rows are
   * blanked too (label, name and mobile in descriptions, those fields in
   * `changes`). Status and assignment are kept. Works on a deleted lead as
   * well; a second call changes nothing.
   *
   * Not touched: sales the lead bought, whose buyer name and mobile are the
   * sale's own record.
   */
  async anonymise(actor: AuthUser, id: number) {
    const lead = await this.leadsRepo.findById(id, false, true);
    if (!lead) throw leadNotFound(id);

    if (!lead.anonymisedAt) {
      const sequelize = this.dbService.getSequelize();
      await sequelize.transaction(async (transaction) => {
        await this.leadsRepo.update(
          id,
          {
            name: ANONYMISED_LEAD_NAME,
            mobile: '',
            broker: null,
            plotText: null,
            anonymisedAt: new Date(),
          },
          transaction,
        );
        await this.leadsRepo.deleteNotes(id, transaction);
        await this.activityLogService.scrubEntity(
          ActivityEntityType.LEAD,
          id,
          {
            label: ANONYMISED_LEAD_NAME,
            blankFields: ['name', 'mobile', 'broker', 'plotText'],
            replace: new Map([
              [lead.name, ANONYMISED_LEAD_NAME],
              [lead.mobile, ''],
            ]),
          },
          transaction,
        );
      });
      void this.activityLogService.safeLog({
        ...ActivityLogService.actorFields(actor),
        action: ActivityAction.LEAD_ANONYMISED,
        entityType: ActivityEntityType.LEAD,
        entityId: id,
        label: ANONYMISED_LEAD_NAME,
        projectId: lead.projectId,
        description: `${actor.name} anonymised a lead`,
        metadata: this.projectMeta(lead),
      });
    }

    const after = (await this.leadsRepo.findById(id, true, true))!;
    return { lead: after, sameMobile: 1 };
  }

  /** GET /leads/export.csv: the same filters and ownership as the list. */
  async exportCsv(actor: AuthUser, query: LeadsParamsDto): Promise<string> {
    const { rows } = await this.leadsRepo.getList(
      await this.filtersFor(actor, query),
      0,
      MAX_EXPORT_ROWS,
      query.orderBy ?? 'createdAt',
      query.order?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC',
    );
    const counts = await this.leadsRepo.countsByMobile(
      rows.map((r) => r.mobile),
    );
    return toCsv(
      [
        'id',
        'createdAt',
        'name',
        'mobile',
        'project',
        'plot',
        'broker',
        'source',
        'status',
        'assignedTo',
        'duplicateMobileCount',
      ],
      rows.map((lead: LeadRow) => [
        lead.id,
        lead.createdAt,
        lead.name,
        lead.mobile,
        lead.project?.name ?? '',
        lead.plotText ?? '',
        lead.broker ?? '',
        lead.source,
        lead.status,
        lead.assignedTo?.name ?? '',
        Math.max(0, (counts.get(lead.mobile) ?? 1) - 1),
      ]),
    );
  }

  /** An active staff member a lead can be given to. */
  private async assertAssignable(userId: number) {
    const user = await this.dbService.getModels().userModel.findByPk(userId);
    if (!user) {
      throw new NotFoundException({
        code: ErrorCode.UserNotFound,
        message: 'Staff member not found',
        details: { userId },
      });
    }
    if (!user.isActive) {
      throw new BadRequestException({
        code: ErrorCode.UserInactive,
        message: `${user.name}'s account is deactivated.`,
        details: { userId },
      });
    }
    return user;
  }

  private projectMeta(lead: LeadRow) {
    return lead.project ? { projectSlug: lead.project.slug } : {};
  }
}
