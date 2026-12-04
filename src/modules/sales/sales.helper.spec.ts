import { ConflictException } from '@nestjs/common';
import { LeadStatus } from 'src/common/Enums/lead.enum';
import { PlotSale, PlotStatus } from 'src/common/Enums/plot.enum';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { RuleBlock, RulePlot } from '../plots/plots.helper';
import {
  assertTransition,
  leadStatusAfter,
  listedTotal,
  SALE_TRANSITIONS,
} from './sales.helper';

describe('sale transitions', () => {
  it('complete: reserved -> completed, plots reserved -> sold', () => {
    expect(SALE_TRANSITIONS.complete).toEqual({
      from: SaleStatus.RESERVED,
      to: SaleStatus.COMPLETED,
      plotsFrom: PlotStatus.RESERVED,
      plotsTo: PlotStatus.SOLD,
    });
  });

  it('cancel: reserved -> cancelled, plots reserved -> available', () => {
    expect(SALE_TRANSITIONS.cancel).toEqual({
      from: SaleStatus.RESERVED,
      to: SaleStatus.CANCELLED,
      plotsFrom: PlotStatus.RESERVED,
      plotsTo: PlotStatus.AVAILABLE,
    });
  });

  it('only a reserved sale can move; completed and cancelled are final', () => {
    expect(() =>
      assertTransition(SaleStatus.RESERVED, 'complete'),
    ).not.toThrow();
    expect(() => assertTransition(SaleStatus.RESERVED, 'cancel')).not.toThrow();
    for (const status of [SaleStatus.COMPLETED, SaleStatus.CANCELLED]) {
      expect(() => assertTransition(status, 'complete')).toThrow(
        ConflictException,
      );
      expect(() => assertTransition(status, 'cancel')).toThrow(
        ConflictException,
      );
    }
  });
});

describe('leadStatusAfter', () => {
  it('reserving marks the lead reserved, unless it already won', () => {
    expect(leadStatusAfter('reserve', LeadStatus.NEW)).toBe(
      LeadStatus.RESERVED,
    );
    expect(leadStatusAfter('reserve', LeadStatus.CONTACTED)).toBe(
      LeadStatus.RESERVED,
    );
    expect(leadStatusAfter('reserve', LeadStatus.WON)).toBeNull();
  });

  it('completing wins the lead', () => {
    expect(leadStatusAfter('complete', LeadStatus.RESERVED)).toBe(
      LeadStatus.WON,
    );
  });

  it('cancelling sends a reserved lead back to contacted', () => {
    expect(leadStatusAfter('cancel', LeadStatus.RESERVED)).toBe(
      LeadStatus.CONTACTED,
    );
    expect(leadStatusAfter('cancel', LeadStatus.WON)).toBeNull();
  });
});

describe('listedTotal', () => {
  const blocks: RuleBlock[] = [
    { id: 1, no: 3, wholeSale: false, price: null },
    { id: 2, no: 19, wholeSale: true, price: 900_00 },
  ];
  const p = (
    id: number,
    blockId: number,
    price: number | null,
    sale = PlotSale.INDIVIDUAL,
  ): RulePlot => ({
    id,
    no: id,
    blockId,
    sale,
    status: PlotStatus.AVAILABLE,
    price,
  });

  it('sums single plots, and counts a whole block once at its block price', () => {
    expect(
      listedTotal(
        [
          p(1, 1, 100_00),
          p(2, 1, 50_00),
          p(3, 2, null, PlotSale.BLOCK),
          p(4, 2, null, PlotSale.BLOCK),
        ],
        blocks,
      ),
    ).toBe(1050_00);
  });

  it('is null when anything has no price', () => {
    expect(listedTotal([p(1, 1, 100_00), p(2, 1, null)], blocks)).toBeNull();
  });
});
