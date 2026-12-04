import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Op, WhereOptions } from 'sequelize';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/common/Enums/activity-log.enum';
import { PlotSale, PlotStatus } from 'src/common/Enums/plot.enum';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { adjustByPercent, toHalalas } from 'src/common/utils/money';
import { DatabaseService } from 'src/database/database.service';
import { ErrorCode } from 'src/shared/error-codes';
import {
  ActivityLogService,
  LogActivityParams,
} from '../activity-log/activity-log.service';
import { Project } from '../projects/projects.interface';
import { ProjectsRepository } from '../projects/projects.repository';
import { ProjectsService } from '../projects/projects.service';
import { blockLabel, plotLabel } from '../activity-log/activity-log.labels';
import { RevalidateService } from '../revalidate/revalidate.service';
import { BulkPlotsDto } from './dto/bulk-plots.dto';
import { PlotsParamsDto } from './dto/plots-params.dto';
import { UpdatePlotDto } from './dto/update-plot.dto';
import { MAX_PRICE_RIYALS, PLOT_HISTORY_LIMIT } from './plots.constants';
import {
  assertNoViolations,
  bulkPrice,
  listNos,
  pricingViolations,
  RuleBlock,
  RulePlot,
} from './plots.helper';
import { PlotRow, toRulePlot } from './plots.interface';
import { PlotsRepository } from './plots.repository';

export interface PlotChange {
  /** Halalas; null removes the price. */
  price?: number | null;
  status?: PlotStatus;
}

interface ChangeOptions {
  /** The change sets a status: refused on plots an open reservation holds. */
  setsStatus: boolean;
  /** A block's new price (halalas), or undefined to leave it. */
  blockPrice?: (block: RuleBlock) => number | null | undefined;
  /** Extra metadata on each activity row (e.g. the bulk action). */
  metadata?: Record<string, unknown>;
}

export interface ChangeResult {
  matched: number;
  changedPlotIds: number[];
  plotIds: number[];
}

const riyals = (halalas: number | null) =>
  halalas === null ? null : halalas / 100;

type Shown = string | number | null;

const describe = (field: string, from: Shown, to: Shown) =>
  `${field} ${from ?? '—'} → ${to ?? '—'}`;

@Injectable()
export class PlotsService {
  constructor(
    private readonly plotsRepo: PlotsRepository,
    private readonly projectsService: ProjectsService,
    private readonly projectsRepo: ProjectsRepository,
    private readonly dbService: DatabaseService,
    private readonly activityLogService: ActivityLogService,
    private readonly revalidateService: RevalidateService,
  ) {}

  async list(
    slug: string,
    query: PlotsParamsDto,
    paging: {
      offset: number;
      limit?: number;
      orderBy: string;
      order: 'ASC' | 'DESC';
    },
  ) {
    const project = await this.projectsService.getBySlug(slug);
    return this.plotsRepo.getList(
      project.id,
      {
        ids: query.ids,
        block: query.block,
        status: query.status,
        use: query.use,
        sale: query.sale,
        areaMin: query.areaMin,
        areaMax: query.areaMax,
        priceMin: toHalalas(query.priceMin) ?? undefined,
        priceMax: toHalalas(query.priceMax) ?? undefined,
        search: query.search,
      },
      paging.offset,
      paging.limit,
      paging.orderBy,
      paging.order,
    );
  }

  async findOne(id: number) {
    const plot = await this.plotsRepo.findById(id);
    if (!plot) throw this.plotNotFound({ plotIds: [id] });
    const [openSale, history] = await Promise.all([
      this.plotsRepo.openSaleFor(id),
      this.plotsRepo.history(id, PLOT_HISTORY_LIMIT),
    ]);
    return { plot, openSale, history };
  }

  /** PATCH /plots/:id (Admin): a price, a status, or both. */
  async update(actor: AuthUser, id: number, dto: UpdatePlotDto) {
    if (dto.price === undefined && dto.status === undefined) {
      throw new BadRequestException({
        code: ErrorCode.InvalidInput,
        message: 'Send a price, a status, or both.',
      });
    }
    const plot = await this.plotsRepo.findById(id);
    if (!plot) throw this.plotNotFound({ plotIds: [id] });
    const project = (await this.projectsRepo.findById(plot.projectId))!;

    const change: PlotChange = {};
    if (dto.price !== undefined) change.price = toHalalas(dto.price);
    if (dto.status !== undefined) change.status = dto.status;

    await this.changePlots(actor, project, { id }, () => change, {
      setsStatus: dto.status !== undefined,
    });
    return (await this.plotsRepo.findById(id))!;
  }

  /** POST /projects/:slug/plots/bulk (Admin). */
  async bulk(actor: AuthUser, slug: string, dto: BulkPlotsDto) {
    const project = await this.projectsService.getBySlug(slug);
    if ((dto.plotIds === undefined) === (dto.blockNo === undefined)) {
      throw new BadRequestException({
        code: ErrorCode.InvalidInput,
        message: 'Choose the plots with either plotIds or blockNo, not both.',
      });
    }

    let where: WhereOptions;
    let blockId: number | null = null;
    if (dto.plotIds) {
      const ids = [...new Set(dto.plotIds)];
      where = { id: { [Op.in]: ids } };
    } else {
      blockId = await this.plotsRepo.blockIdByNo(project.id, dto.blockNo!);
      if (!blockId) {
        throw new NotFoundException({
          code: ErrorCode.BlockNotFound,
          message: `Block ${dto.blockNo} is not in ${project.name}.`,
          details: { blockNo: dto.blockNo },
        });
      }
      where = { blockId };
    }

    const value = dto.value;
    const metadata = {
      bulk: {
        action: dto.action,
        value,
        ...(dto.blockNo !== undefined && { blockNo: dto.blockNo }),
      },
    };

    let result: ChangeResult;
    switch (dto.action) {
      case 'setStatus': {
        const statuses = Object.values(PlotStatus) as unknown[];
        if (!statuses.includes(value)) {
          throw this.badValue(
            `For setStatus, value must be one of ${statuses.join(', ')}.`,
          );
        }
        result = await this.changePlots(
          actor,
          project,
          where,
          () => ({ status: value as PlotStatus }),
          { setsStatus: true, metadata },
        );
        break;
      }
      case 'setPrice': {
        if (
          value !== null &&
          !(
            typeof value === 'number' &&
            Number.isFinite(value) &&
            value > 0 &&
            value <= MAX_PRICE_RIYALS
          )
        ) {
          throw this.badValue(
            'For setPrice, value must be a price in riyals greater than 0, or null.',
          );
        }
        result = await this.changePlots(
          actor,
          project,
          where,
          (plot) => ({ price: bulkPrice('setPrice', value, plot.price) }),
          { setsStatus: false, metadata },
        );
        break;
      }
      case 'adjustPercent': {
        if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value <= -100 ||
          value > 1000
        ) {
          throw this.badValue(
            'For adjustPercent, value must be a percentage above -100 (e.g. 5 or -2.5).',
          );
        }
        result = await this.changePlots(
          actor,
          project,
          where,
          (plot) => ({ price: bulkPrice('adjustPercent', value, plot.price) }),
          {
            setsStatus: false,
            metadata,
            // A whole block selected by number moves with its plots.
            blockPrice: (block) =>
              blockId !== null &&
              block.id === blockId &&
              block.wholeSale &&
              block.price !== null
                ? adjustByPercent(block.price, value)
                : undefined,
          },
        );
        break;
      }
      default:
        throw this.badValue('Unknown action.');
    }

    if (dto.plotIds && result.matched !== new Set(dto.plotIds).size) {
      // Unreachable in practice: changePlots refuses a partial match first.
      throw this.plotNotFound();
    }
    return {
      matched: result.matched,
      changed: result.changedPlotIds.length,
      plots: await this.plotsRepo.findByIds(result.plotIds),
    };
  }

  /**
   * The one path every admin price/status change takes:
   *
   * 1. read the selected plots for update, and every plot of any block sold
   *    whole that they touch;
   * 2. work out the state after the change, in memory;
   * 3. check it against the site's catalogue rules (plots.helper.ts), and
   *    refuse the whole change if any rule breaks;
   * 4. save, in the same transaction;
   * 5. after commit: an activity row per changed plot/block, and the site's
   *    revalidate webhook (both fire-and-forget).
   */
  async changePlots(
    actor: AuthUser,
    project: Project,
    where: WhereOptions,
    compute: (plot: RulePlot) => PlotChange,
    options: ChangeOptions,
  ): Promise<ChangeResult> {
    const sequelize = this.dbService.getSequelize();
    const outcome = await sequelize.transaction(async (transaction) => {
      const rows = await this.plotsRepo.lockPlots(
        { ...(where as object), projectId: project.id },
        transaction,
      );
      const requested = this.requestedIds(where);
      if (!rows.length) {
        throw this.plotNotFound(
          requested ? { plotIds: [...requested] } : undefined,
        );
      }
      if (requested && requested.size !== rows.length) {
        const found = new Set(rows.map((r) => r.id));
        const missing = [...requested].filter((id) => !found.has(id));
        throw new NotFoundException({
          code: ErrorCode.PlotNotFound,
          message: `Plot id ${missing.join(', ')} is not in ${project.name}.`,
          details: { plotIds: missing },
        });
      }
      const targets = rows.map(toRulePlot);

      if (options.setsStatus) {
        const held = await this.plotsRepo.openSalesHolding(
          targets.map((p) => p.id),
          transaction,
        );
        if (held.length) {
          const heldIds = new Set(held.map((h) => h.plotId));
          const nos = targets
            .filter((p) => heldIds.has(p.id))
            .map((p) => p.no)
            .sort((a, b) => a - b);
          throw new ConflictException({
            code: ErrorCode.PlotInOpenSale,
            message: `Plot ${listNos(nos)} is held by an open reservation. Complete or cancel the sale instead.`,
            details: {
              plotNos: nos,
              saleIds: [...new Set(held.map((h) => h.saleId))].sort(
                (a, b) => a - b,
              ),
            },
          });
        }
      }

      const blocks = await this.plotsRepo.blocksByIds(
        [...new Set(targets.map((p) => p.blockId))],
        transaction,
      );
      const members = (
        await this.plotsRepo.lockWholeBlockMembers(
          blocks,
          targets
            .filter((p) => p.sale === PlotSale.BLOCK)
            .map((p) => p.blockId),
          transaction,
        )
      ).map(toRulePlot);

      const after = new Map<number, RulePlot>();
      for (const plot of targets) {
        const change = compute(plot);
        after.set(plot.id, {
          ...plot,
          ...(change.price !== undefined && { price: change.price }),
          ...(change.status !== undefined && { status: change.status }),
        });
      }
      const blocksAfter = blocks.map((block) => {
        const price = options.blockPrice?.(block);
        return price === undefined ? block : { ...block, price };
      });

      const checked = new Map<number, RulePlot>();
      for (const plot of [...members, ...targets]) {
        checked.set(plot.id, after.get(plot.id) ?? plot);
      }
      assertNoViolations(
        pricingViolations(project, blocksAfter, [...checked.values()]),
      );

      const plotChanges = targets
        .map((before) => {
          const next = after.get(before.id)!;
          const patch: {
            id: number;
            price?: number | null;
            status?: PlotStatus;
          } = { id: before.id };
          if (next.price !== before.price) patch.price = next.price;
          if (next.status !== before.status) patch.status = next.status;
          return Object.keys(patch).length > 1 ? { before, next, patch } : null;
        })
        .filter((c) => c !== null);
      await this.plotsRepo.savePlotChanges(
        plotChanges.map((c) => c.patch),
        transaction,
      );

      const blockChanges = blocksAfter
        .map((next, i) => ({ before: blocks[i], next }))
        .filter(({ before, next }) => before.price !== next.price);
      for (const { next } of blockChanges) {
        await this.plotsRepo.saveBlockPrice(next.id, next.price, transaction);
      }

      return { targets, blocks, plotChanges, blockChanges };
    });

    const blockNo = new Map(outcome.blocks.map((b) => [b.id, b.no]));
    const logs: LogActivityParams[] = outcome.plotChanges.map(
      ({ before, next }) => {
        const changes: Record<string, { from: Shown; to: Shown }> = {};
        if (next.price !== before.price) {
          changes.price = {
            from: riyals(before.price),
            to: riyals(next.price),
          };
        }
        if (next.status !== before.status) {
          changes.status = { from: before.status, to: next.status };
        }
        return {
          ...ActivityLogService.actorFields(actor),
          action: changes.status
            ? ActivityAction.PLOT_STATUS_CHANGED
            : ActivityAction.PLOT_PRICE_CHANGED,
          entityType: ActivityEntityType.PLOT,
          entityId: before.id,
          label: plotLabel(before.no),
          projectId: project.id,
          description: `${actor.name} changed plot ${before.no}: ${Object.entries(
            changes,
          )
            .map(([field, c]) => describe(field, c.from, c.to))
            .join(', ')}`,
          changes,
          metadata: {
            projectSlug: project.slug,
            plotNo: before.no,
            blockNo: blockNo.get(before.blockId),
            ...options.metadata,
          },
        };
      },
    );
    for (const { before, next } of outcome.blockChanges) {
      logs.push({
        ...ActivityLogService.actorFields(actor),
        action: ActivityAction.BLOCK_PRICE_CHANGED,
        entityType: ActivityEntityType.BLOCK,
        entityId: before.id,
        label: blockLabel(before.no),
        projectId: project.id,
        description: `${actor.name} changed block ${before.no}: ${describe('price', riyals(before.price), riyals(next.price))}`,
        changes: {
          price: { from: riyals(before.price), to: riyals(next.price) },
        },
        metadata: {
          projectSlug: project.slug,
          blockNo: before.no,
          ...options.metadata,
        },
      });
    }
    void this.activityLogService.safeLogBulk(logs);
    if (logs.length)
      void this.revalidateService.projectsChanged([project.slug]);

    return {
      matched: outcome.targets.length,
      changedPlotIds: outcome.plotChanges.map((c) => c.before.id),
      plotIds: outcome.targets.map((p) => p.id),
    };
  }

  /** The ids a `{ id: x }` or `{ id: { [Op.in]: [...] } }` selection asked for. */
  private requestedIds(where: WhereOptions): Set<number> | null {
    const id = (where as Record<string, unknown>).id;
    if (typeof id === 'number') return new Set([id]);
    if (id && typeof id === 'object' && Op.in in id) {
      return new Set((id as Record<symbol, number[]>)[Op.in]);
    }
    return null;
  }

  private plotNotFound(details?: Record<string, unknown>) {
    return new NotFoundException({
      code: ErrorCode.PlotNotFound,
      message: 'Plot not found',
      ...(details && { details }),
    });
  }

  private badValue(message: string) {
    return new BadRequestException({
      code: ErrorCode.ValidationError,
      message,
      errors: [message],
    });
  }
}

export type { PlotRow };
