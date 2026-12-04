import { ConflictException } from '@nestjs/common';
import { LeadStatus } from 'src/common/Enums/lead.enum';
import { PlotStatus } from 'src/common/Enums/plot.enum';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { ErrorCode } from 'src/shared/error-codes';
import { RuleBlock, RulePlot, soldWithBlock } from '../plots/plots.helper';

/**
 * A sale's life and what it does to its plots and its lead:
 *
 *   reserve   (new)    → reserved    plots available → reserved   lead → reserved
 *   complete  reserved → completed   plots reserved  → sold       lead → won
 *   cancel    reserved → cancelled   plots reserved  → available  lead reserved → contacted
 *
 * Cancel is Admin only (enforced on the route). Completed and cancelled are
 * final.
 */
export type SaleTransition = 'complete' | 'cancel';

export const SALE_TRANSITIONS: Record<
  SaleTransition,
  {
    from: SaleStatus;
    to: SaleStatus;
    plotsFrom: PlotStatus;
    plotsTo: PlotStatus;
  }
> = {
  complete: {
    from: SaleStatus.RESERVED,
    to: SaleStatus.COMPLETED,
    plotsFrom: PlotStatus.RESERVED,
    plotsTo: PlotStatus.SOLD,
  },
  cancel: {
    from: SaleStatus.RESERVED,
    to: SaleStatus.CANCELLED,
    plotsFrom: PlotStatus.RESERVED,
    plotsTo: PlotStatus.AVAILABLE,
  },
};

/** 409 INVALID_STATUS_TRANSITION unless the sale can take this step. */
export function assertTransition(
  current: SaleStatus,
  transition: SaleTransition,
  saleId?: number,
): void {
  const rule = SALE_TRANSITIONS[transition];
  if (current !== rule.from) {
    throw new ConflictException({
      code: ErrorCode.InvalidStatusTransition,
      message: `Only a reserved sale can be ${transition === 'complete' ? 'completed' : 'cancelled'}; this one is ${current}.`,
      details: { saleId: saleId ?? null, status: current },
    });
  }
}

/** The lead's status after a step, or null to leave it as it is. */
export function leadStatusAfter(
  step: 'reserve' | SaleTransition,
  current: LeadStatus,
): LeadStatus | null {
  switch (step) {
    case 'reserve':
      // A lead who already bought something stays won.
      return current === LeadStatus.WON || current === LeadStatus.RESERVED
        ? null
        : LeadStatus.RESERVED;
    case 'complete':
      return current === LeadStatus.WON ? null : LeadStatus.WON;
    case 'cancel':
      return current === LeadStatus.RESERVED ? LeadStatus.CONTACTED : null;
  }
}

/**
 * The listed price of a selection, in halalas: single plots at their own
 * price, a block sold whole at the block's price once. Null when anything in
 * it has no price (the sale then has no agreed price until one is given).
 */
export function listedTotal(
  plots: RulePlot[],
  blocks: RuleBlock[],
): number | null {
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const counted = new Set<number>();
  let total = 0;
  for (const plot of plots) {
    const block = blockById.get(plot.blockId);
    if (soldWithBlock(plot, block)) {
      if (counted.has(plot.blockId)) continue;
      counted.add(plot.blockId);
      if (!block?.price) return null;
      total += block.price;
    } else {
      if (plot.price === null) return null;
      total += plot.price;
    }
  }
  return total;
}
