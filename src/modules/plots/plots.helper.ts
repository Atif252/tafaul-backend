import { BadRequestException, ConflictException } from '@nestjs/common';
import { PlotSale, PlotStatus } from 'src/common/Enums/plot.enum';
import { adjustByPercent } from 'src/common/utils/money';
import { ErrorCode } from 'src/shared/error-codes';

/**
 * The public site's catalogue rules (tafaul-real-estate
 * src/utils/buildCatalog.ts), checked here BEFORE a price or status is saved,
 * so the site can never be handed data its catalogue would refuse:
 *
 * 1. A block sold whole (blocks.wholeSale) is never split. Its plots are
 *    offered, reserved, sold and freed together, so they always share one
 *    status, and a reservation must take every one of them.
 * 2. In a priced project, a plot offered on its own (sale individual or
 *    developer) that is available must have a price.
 * 3. In a priced project, a block sold whole whose plots are available must
 *    have a block price (its whole value; the site's `value`).
 *
 * Every function here is pure: callers load the plots and blocks involved,
 * apply the change in memory, and ask whether the result is allowed.
 */

export interface RulePlot {
  id: number;
  no: number;
  blockId: number;
  sale: PlotSale;
  status: PlotStatus;
  /** Halalas. */
  price: number | null;
}

export interface RuleBlock {
  id: number;
  no: number;
  wholeSale: boolean;
  /** Halalas. */
  price: number | null;
}

export interface RuleViolation {
  code: string;
  message: string;
  /** The `details` of the error response; shapes in docs/errors.md. */
  details: Record<string, unknown>;
}

const MAX_LISTED = 10;

const sortedNos = (plots: { no: number }[]) =>
  plots.map((p) => p.no).sort((a, b) => a - b);

/** "12, 13, 14 and 9 more" */
export function listNos(nos: number[]): string {
  const sorted = [...nos].sort((a, b) => a - b);
  if (sorted.length <= MAX_LISTED) return sorted.join(', ');
  return `${sorted.slice(0, MAX_LISTED).join(', ')} and ${sorted.length - MAX_LISTED} more`;
}

const priced = (price: number | null | undefined) =>
  price !== null && price !== undefined && price > 0;

/** A plot that may only go with its whole block. */
export function soldWithBlock(plot: RulePlot, block?: RuleBlock): boolean {
  return plot.sale === PlotSale.BLOCK || Boolean(block?.wholeSale);
}

/**
 * Rules 1-3 over a set of plots in their state AFTER the change. `plots` must
 * hold every plot of each block-sold-whole block it touches, or rule 1 can't
 * see the others.
 */
export function pricingViolations(
  project: { priced: boolean },
  blocks: RuleBlock[],
  plots: RulePlot[],
): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const byBlock = new Map<number, RulePlot[]>();
  for (const plot of plots) {
    const list = byBlock.get(plot.blockId) ?? [];
    list.push(plot);
    byBlock.set(plot.blockId, list);
  }

  for (const [blockId, members] of byBlock) {
    const block = blockById.get(blockId);
    const whole = members.some((p) => soldWithBlock(p, block));
    if (!whole) continue;
    const no = block?.no ?? members[0].blockId;

    const statuses = [...new Set(members.map((p) => p.status))];
    if (statuses.length > 1) {
      violations.push({
        code: ErrorCode.BlockSoldWhole,
        message: `Block ${no} is sold whole, so all its plots must share one status (they would be ${statuses.join(' and ')}). Change the whole block at once.`,
        details: { blockNo: no, plotNos: sortedNos(members) },
      });
    }
    const anyAvailable = members.some((p) => p.status === PlotStatus.AVAILABLE);
    if (project.priced && anyAvailable && !priced(block?.price)) {
      violations.push({
        code: ErrorCode.BlockPriceRequired,
        message: `Block ${no} is sold whole and has available plots, so it needs a block price.`,
        details: { blockNo: no },
      });
    }
  }

  if (project.priced) {
    const unpriced = plots.filter(
      (p) =>
        p.status === PlotStatus.AVAILABLE &&
        !soldWithBlock(p, blockById.get(p.blockId)) &&
        !priced(p.price),
    );
    if (unpriced.length) {
      violations.push({
        code: ErrorCode.PlotPriceRequired,
        message: `An available plot in a priced project needs a price: plot ${listNos(unpriced.map((p) => p.no))}.`,
        details: { plotNos: sortedNos(unpriced) },
      });
    }
  }
  return violations;
}

/**
 * What a reservation must satisfy: every plot available, and a block sold
 * whole taken in full. `blockMembers` holds every plot of each block the
 * selection touches.
 */
export function reservationViolations(
  selected: RulePlot[],
  blocks: RuleBlock[],
  blockMembers: RulePlot[],
): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const notAvailable = selected.filter(
    (p) => p.status !== PlotStatus.AVAILABLE,
  );
  if (notAvailable.length) {
    violations.push({
      code: ErrorCode.PlotNotAvailable,
      message: `Only available plots can be reserved: plot ${listNos(notAvailable.map((p) => p.no))} is not available.`,
      details: { plotNos: sortedNos(notAvailable) },
    });
  }
  violations.push(...wholeBlockViolations(selected, blocks, blockMembers));
  return violations;
}

/**
 * A set of plots that moves together (a reservation, its completion or its
 * cancellation) must include every plot of each block sold whole it touches.
 */
export function wholeBlockViolations(
  selected: RulePlot[],
  blocks: RuleBlock[],
  blockMembers: RulePlot[],
): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const chosen = new Set(selected.map((p) => p.id));
  const touched = new Set(
    selected
      .filter((p) => soldWithBlock(p, blockById.get(p.blockId)))
      .map((p) => p.blockId),
  );
  for (const blockId of touched) {
    const members = blockMembers.filter((p) => p.blockId === blockId);
    const missing = members.filter((p) => !chosen.has(p.id));
    if (missing.length) {
      const no = blockById.get(blockId)?.no ?? blockId;
      violations.push({
        code: ErrorCode.BlockSoldWhole,
        message: `Block ${no} is sold whole: all ${members.length} of its plots go together (missing plot ${listNos(missing.map((p) => p.no))}).`,
        details: {
          blockNo: no,
          plotNos: sortedNos(members),
          missingPlotNos: sortedNos(missing),
        },
      });
    }
  }
  return violations;
}

/**
 * Throws the first violation's code and details, with every violation's
 * message in `errors`. A plot that is not available is a 409 (someone else got
 * there first); the rest are 400s (the request itself can never succeed as
 * sent).
 */
export function assertNoViolations(violations: RuleViolation[]): void {
  if (!violations.length) return;
  const [first] = violations;
  const body = {
    code: first.code,
    message: violations.map((v) => v.message).join(' '),
    errors: violations.map((v) => v.message),
    details: first.details,
  };
  if (first.code === ErrorCode.PlotNotAvailable) {
    throw new ConflictException(body);
  }
  throw new BadRequestException(body);
}

export type BulkPriceAction = 'setPrice' | 'adjustPercent';

/**
 * A plot's new price (halalas) under a bulk price action. setPrice: the given
 * riyals, rounded to the halala (null clears it). adjustPercent: the current
 * price moved by `value` percent, rounded to the halala; an unpriced plot
 * stays unpriced.
 */
export function bulkPrice(
  action: BulkPriceAction,
  value: number | null,
  current: number | null,
): number | null {
  if (action === 'setPrice') {
    return value === null ? null : Math.round(value * 100);
  }
  if (current === null || value === null) return current;
  return adjustByPercent(current, value);
}
