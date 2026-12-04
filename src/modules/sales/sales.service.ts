import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Op } from 'sequelize';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/common/Enums/activity-log.enum';
import { LeadStatus } from 'src/common/Enums/lead.enum';
import { PlotSale, PlotStatus } from 'src/common/Enums/plot.enum';
import { UserRole } from 'src/common/Enums/user.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import {
  assertOwnership,
  ownerScope,
} from 'src/common/ownership/ownership.util';
import { toHalalas } from 'src/common/utils/money';
import { DatabaseService } from 'src/database/database.service';
import { ErrorCode } from 'src/shared/error-codes';
import {
  ActivityLogService,
  LogActivityParams,
} from '../activity-log/activity-log.service';
import { LeadsRepository } from '../leads/leads.repository';
import { LeadsService } from '../leads/leads.service';
import {
  assertNoViolations,
  listNos,
  pricingViolations,
  reservationViolations,
  RulePlot,
  wholeBlockViolations,
} from '../plots/plots.helper';
import { toRulePlot } from '../plots/plots.interface';
import { PlotsRepository } from '../plots/plots.repository';
import { Project } from '../projects/projects.interface';
import { ProjectsRepository } from '../projects/projects.repository';
import { ProjectsService } from '../projects/projects.service';
import { plotLabel } from '../activity-log/activity-log.labels';
import { RevalidateService } from '../revalidate/revalidate.service';
import { ReserveSaleDto } from './dto/reserve-sale.dto';
import { SalesParamsDto } from './dto/sales-params.dto';
import {
  assertTransition,
  leadStatusAfter,
  listedTotal,
  SALE_TRANSITIONS,
  SaleTransition,
} from './sales.helper';
import { SaleRow } from './sales.interface';
import { SalesRepository } from './sales.repository';

const saleNotFound = (saleId: number) =>
  new NotFoundException({
    code: ErrorCode.SaleNotFound,
    message: 'Sale not found',
    details: { saleId },
  });

/** A conditional update moved fewer plots than asked: someone got there first. */
const someoneElseFirst = (plots: { no: number }[]) =>
  new ConflictException({
    code: ErrorCode.PlotNotAvailable,
    message:
      'One of these plots was changed by someone else a moment ago. Reload and try again.',
    details: { plotNos: plots.map((p) => p.no).sort((a, b) => a - b) },
  });

@Injectable()
export class SalesService {
  constructor(
    private readonly salesRepo: SalesRepository,
    private readonly plotsRepo: PlotsRepository,
    private readonly leadsRepo: LeadsRepository,
    private readonly leadsService: LeadsService,
    private readonly projectsService: ProjectsService,
    private readonly projectsRepo: ProjectsRepository,
    private readonly dbService: DatabaseService,
    private readonly activityLogService: ActivityLogService,
    private readonly revalidateService: RevalidateService,
  ) {}

  async list(
    actor: AuthUser,
    query: SalesParamsDto,
    paging: {
      offset: number;
      limit?: number;
      orderBy: string;
      order: 'ASC' | 'DESC';
    },
  ) {
    let projectId: number | undefined;
    if (query.projectSlug) {
      projectId =
        (await this.projectsService.findBySlug(query.projectSlug))?.id ?? -1;
    }
    return this.salesRepo.getList(
      {
        status: query.status,
        projectId,
        // Sales stay pinned to their own sales whatever leadId they ask
        // about, so a lead that isn't theirs shows nothing.
        salespersonId: ownerScope(actor, query.salespersonId) ?? undefined,
        leadId: query.leadId,
      },
      paging.offset,
      paging.limit,
      paging.orderBy,
      paging.order,
    );
  }

  /** A sale the caller may see (Sales: their own), or 404/403. */
  async findOne(actor: AuthUser, id: number): Promise<SaleRow> {
    const sale = await this.salesRepo.findById(id);
    if (!sale) throw saleNotFound(id);
    assertOwnership({
      role: actor.role,
      actorId: actor.id,
      record: { ownerId: sale.salespersonId },
      context: `sale #${id}`,
    });
    return sale;
  }

  /**
   * POST /sales: reserves plots for a buyer.
   *
   * Inside one transaction the plots are read FOR UPDATE (MySQL/PostgreSQL;
   * SQLite locks the database for the write instead), checked (every plot
   * available, a block sold whole taken in full), and moved to reserved with
   * a conditional update that must move all of them. Two people reserving the
   * same plot at once: one wins, the other gets 409 PLOT_NOT_AVAILABLE.
   */
  async reserve(actor: AuthUser, dto: ReserveSaleDto): Promise<SaleRow> {
    const project = await this.projectsService.getBySlug(dto.projectSlug);
    const salespersonId = await this.resolveSalesperson(actor, dto);
    const lead = dto.leadId
      ? await this.leadsService.getOwned(actor, dto.leadId)
      : null;
    const plotIds = [...new Set(dto.plotIds)];
    const sequelize = this.dbService.getSequelize();

    const outcome = await sequelize.transaction(async (transaction) => {
      const rows = await this.plotsRepo.lockPlots(
        { id: { [Op.in]: plotIds } },
        transaction,
      );
      if (rows.length !== plotIds.length) {
        const found = new Set(rows.map((r) => r.id));
        const missing = plotIds.filter((id) => !found.has(id));
        throw new NotFoundException({
          code: ErrorCode.PlotNotFound,
          message: `Plot id ${missing.join(', ')} not found.`,
          details: { plotIds: missing },
        });
      }
      const elsewhere = rows.filter((r) => r.projectId !== project.id);
      if (elsewhere.length) {
        throw new BadRequestException({
          code: ErrorCode.PlotProjectMismatch,
          message: `Plot ${listNos(elsewhere.map((r) => r.no))} is not in ${project.name}.`,
          details: {
            plotNos: elsewhere.map((r) => r.no).sort((a, b) => a - b),
          },
        });
      }
      const selected = rows.map(toRulePlot);
      const blocks = await this.plotsRepo.blocksByIds(
        [...new Set(selected.map((p) => p.blockId))],
        transaction,
      );
      const members = (
        await this.plotsRepo.lockWholeBlockMembers(
          blocks,
          selected
            .filter((p) => p.sale === PlotSale.BLOCK)
            .map((p) => p.blockId),
          transaction,
        )
      ).map(toRulePlot);
      assertNoViolations(reservationViolations(selected, blocks, members));

      const moved = await this.salesRepo.movePlots(
        plotIds,
        PlotStatus.AVAILABLE,
        PlotStatus.RESERVED,
        transaction,
      );
      if (moved !== plotIds.length) throw someoneElseFirst(selected);

      const agreedPrice =
        dto.agreedPrice !== undefined
          ? toHalalas(dto.agreedPrice)
          : listedTotal(selected, blocks);
      const now = new Date();
      const sale = await this.salesRepo.createSale(
        {
          projectId: project.id,
          leadId: lead?.id ?? null,
          buyerName: dto.buyerName,
          buyerMobile: dto.buyerMobile,
          salespersonId,
          createdById: actor.id,
          agreedPrice,
          reservedAt: now,
        },
        selected.map((p) => ({ plotId: p.id, listedPrice: p.price })),
        transaction,
      );

      const leadTo = lead ? leadStatusAfter('reserve', lead.status) : null;
      if (lead && leadTo) {
        await this.leadsRepo.update(lead.id, { status: leadTo }, transaction);
      }
      return { sale, selected, blocks, leadTo };
    });

    this.logStep(actor, project, outcome.sale.id, 'reserve', {
      plots: outcome.selected,
      plotsFrom: PlotStatus.AVAILABLE,
      plotsTo: PlotStatus.RESERVED,
      blockNo: new Map(outcome.blocks.map((b) => [b.id, b.no])),
      buyerName: dto.buyerName,
      lead: lead ? { ...lead, to: outcome.leadTo } : null,
      extra: { buyerName: dto.buyerName, salespersonId },
    });
    return this.findOne(actor, outcome.sale.id);
  }

  /** PATCH /sales/:id/complete: the buyer paid. Plots become sold. */
  async complete(actor: AuthUser, id: number) {
    return this.transition(actor, id, 'complete');
  }

  /** PATCH /sales/:id/cancel (Admin): plots become available again. */
  async cancel(actor: AuthUser, id: number, reason: string) {
    return this.transition(actor, id, 'cancel', reason);
  }

  private async transition(
    actor: AuthUser,
    id: number,
    step: SaleTransition,
    reason?: string,
  ): Promise<SaleRow> {
    const current = await this.findOne(actor, id);
    assertTransition(current.status, step, id);
    const rule = SALE_TRANSITIONS[step];
    const project = (await this.projectsRepo.findById(current.projectId))!;
    const lead = current.leadId
      ? await this.leadsRepo.findById(current.leadId)
      : null;
    const sequelize = this.dbService.getSequelize();

    const outcome = await sequelize.transaction(async (transaction) => {
      const sale = await this.salesRepo.lockSale(id, transaction);
      if (!sale) throw saleNotFound(id);
      assertTransition(sale.status, step, id);

      const plotIds = await this.salesRepo.plotIdsOf(id, transaction);
      const plots = (
        await this.plotsRepo.lockPlots(
          { id: { [Op.in]: plotIds } },
          transaction,
        )
      ).map(toRulePlot);
      const blocks = await this.plotsRepo.blocksByIds(
        [...new Set(plots.map((p) => p.blockId))],
        transaction,
      );
      const members = (
        await this.plotsRepo.lockWholeBlockMembers(
          blocks,
          plots.filter((p) => p.sale === PlotSale.BLOCK).map((p) => p.blockId),
          transaction,
        )
      ).map(toRulePlot);

      // A block sold whole moves together (a reservation always took all of
      // it; this guards against a block whose plots changed since), and
      // freeing plots in a priced project needs them priced.
      const after = new Map<number, RulePlot>(
        plots.map((p) => [p.id, { ...p, status: rule.plotsTo }]),
      );
      assertNoViolations([
        ...wholeBlockViolations(plots, blocks, members),
        ...(rule.plotsTo === PlotStatus.AVAILABLE
          ? pricingViolations(project, blocks, [
              ...new Map(
                [...members, ...plots].map((p) => [p.id, after.get(p.id) ?? p]),
              ).values(),
            ])
          : []),
      ]);

      const moved = await this.salesRepo.movePlots(
        plotIds,
        rule.plotsFrom,
        rule.plotsTo,
        transaction,
      );
      if (moved !== plotIds.length) throw someoneElseFirst(plots);

      const now = new Date();
      await sale.update(
        step === 'complete'
          ? { status: rule.to, completedAt: now }
          : { status: rule.to, cancelledAt: now, cancelReason: reason },
        { transaction },
      );

      const leadTo = lead ? leadStatusAfter(step, lead.status) : null;
      if (lead && leadTo) {
        await this.leadsRepo.update(lead.id, { status: leadTo }, transaction);
      }
      return { plots, blocks, leadTo };
    });

    this.logStep(actor, project, id, step, {
      plots: outcome.plots,
      plotsFrom: rule.plotsFrom,
      plotsTo: rule.plotsTo,
      blockNo: new Map(outcome.blocks.map((b) => [b.id, b.no])),
      buyerName: current.buyerName,
      lead: lead ? { ...lead, to: outcome.leadTo } : null,
      extra: reason ? { reason } : {},
    });
    return this.findOne(actor, id);
  }

  /**
   * After commit: the sale's own row, a status row per plot (so each plot's
   * history is complete), the lead's status row, and the site's webhook.
   */
  private logStep(
    actor: AuthUser,
    project: Project,
    saleId: number,
    step: 'reserve' | SaleTransition,
    info: {
      plots: RulePlot[];
      plotsFrom: PlotStatus;
      plotsTo: PlotStatus;
      blockNo: Map<number, number>;
      buyerName: string;
      lead: {
        id: number;
        name: string;
        status: LeadStatus;
        to: LeadStatus | null;
      } | null;
      extra: Record<string, unknown>;
    },
  ): void {
    const actorFields = ActivityLogService.actorFields(actor);
    const plotNos = info.plots.map((p) => p.no).sort((a, b) => a - b);
    const verb = {
      reserve: 'reserved',
      complete: 'completed',
      cancel: 'cancelled',
    }[step];
    const action = {
      reserve: ActivityAction.SALE_RESERVED,
      complete: ActivityAction.SALE_COMPLETED,
      cancel: ActivityAction.SALE_CANCELLED,
    }[step];

    const logs: LogActivityParams[] = [
      {
        ...actorFields,
        action,
        entityType: ActivityEntityType.SALE,
        entityId: saleId,
        label: info.buyerName,
        projectId: project.id,
        description: `${actor.name} ${verb} sale #${saleId} (plot ${listNos(plotNos)})`,
        ...(step !== 'reserve' && {
          changes: {
            status: {
              from: SALE_TRANSITIONS[step].from,
              to: SALE_TRANSITIONS[step].to,
            },
          },
        }),
        metadata: {
          projectSlug: project.slug,
          plotNos,
          leadId: info.lead?.id ?? null,
          ...info.extra,
        },
      },
      ...info.plots.map((plot) => ({
        ...actorFields,
        action: ActivityAction.PLOT_STATUS_CHANGED,
        entityType: ActivityEntityType.PLOT,
        entityId: plot.id,
        label: plotLabel(plot.no),
        projectId: project.id,
        description: `Plot ${plot.no} ${info.plotsFrom} → ${info.plotsTo} (sale #${saleId} ${verb} by ${actor.name})`,
        changes: { status: { from: info.plotsFrom, to: info.plotsTo } },
        metadata: {
          projectSlug: project.slug,
          plotNo: plot.no,
          blockNo: info.blockNo.get(plot.blockId),
          saleId,
        },
      })),
    ];
    if (info.lead?.to) {
      logs.push({
        ...actorFields,
        action: ActivityAction.LEAD_STATUS_CHANGED,
        entityType: ActivityEntityType.LEAD,
        entityId: info.lead.id,
        label: info.lead.name,
        projectId: project.id,
        description: `Lead ${info.lead.name} ${info.lead.status} → ${info.lead.to} (sale #${saleId} ${verb})`,
        changes: { status: { from: info.lead.status, to: info.lead.to } },
        metadata: { projectSlug: project.slug, saleId },
      });
    }
    void this.activityLogService.safeLogBulk(logs);
    void this.revalidateService.projectsChanged([project.slug]);
  }

  /** Sales record their own sales; an Admin may record one for anyone active. */
  private async resolveSalesperson(
    actor: AuthUser,
    dto: ReserveSaleDto,
  ): Promise<number> {
    if (dto.salespersonId === undefined || dto.salespersonId === actor.id) {
      return actor.id;
    }
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException({
        code: ErrorCode.Forbidden,
        message: 'Only an admin can record a sale for someone else.',
      });
    }
    const user = await this.dbService
      .getModels()
      .userModel.findByPk(dto.salespersonId);
    if (!user) {
      throw new NotFoundException({
        code: ErrorCode.UserNotFound,
        message: 'Salesperson not found',
        details: { userId: dto.salespersonId },
      });
    }
    if (!user.isActive) {
      throw new BadRequestException({
        code: ErrorCode.UserInactive,
        message: `${user.name}'s account is deactivated.`,
        details: { userId: user.id },
      });
    }
    return user.id;
  }
}
