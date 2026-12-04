import { BadRequestException, ConflictException } from '@nestjs/common';
import { PlotSale, PlotStatus } from 'src/common/Enums/plot.enum';
import {
  assertNoViolations,
  bulkPrice,
  pricingViolations,
  reservationViolations,
  RuleBlock,
  RulePlot,
} from './plots.helper';

const plot = (over: Partial<RulePlot> & { id: number }): RulePlot => ({
  no: over.id,
  blockId: 1,
  sale: PlotSale.INDIVIDUAL,
  status: PlotStatus.AVAILABLE,
  price: 100_000_00,
  ...over,
});

const open: RuleBlock = { id: 1, no: 3, wholeSale: false, price: null };
const whole: RuleBlock = {
  id: 2,
  no: 19,
  wholeSale: true,
  price: 9_365_082_00,
};
const wholePlots = [1, 2, 3].map((n) =>
  plot({ id: 100 + n, blockId: 2, sale: PlotSale.BLOCK, price: null }),
);

const codes = (v: { code: string }[]) => v.map((x) => x.code);

describe('pricingViolations (the site’s buildCatalog rules)', () => {
  it('accepts priced available plots and an intact, priced whole block', () => {
    expect(
      pricingViolations(
        { priced: true },
        [open, whole],
        [plot({ id: 1 }), ...wholePlots],
      ),
    ).toEqual([]);
  });

  it('refuses an available single plot without a price in a priced project', () => {
    const v = pricingViolations(
      { priced: true },
      [open],
      [plot({ id: 56, price: null })],
    );
    expect(codes(v)).toEqual(['PLOT_PRICE_REQUIRED']);
    expect(v[0].message).toContain('plot 56');
    expect(v[0].details).toEqual({ plotNos: [56] });
  });

  it('allows an unpriced plot that is sold or reserved, or in an unpriced project', () => {
    expect(
      pricingViolations(
        { priced: true },
        [open],
        [
          plot({ id: 1, price: null, status: PlotStatus.SOLD }),
          plot({ id: 2, price: null, status: PlotStatus.RESERVED }),
        ],
      ),
    ).toEqual([]);
    expect(
      pricingViolations(
        { priced: false },
        [open],
        [plot({ id: 1, price: null })],
      ),
    ).toEqual([]);
  });

  it('refuses splitting a block sold whole', () => {
    const split = wholePlots.map((p, i) =>
      i === 0 ? { ...p, status: PlotStatus.SOLD } : p,
    );
    const v = pricingViolations({ priced: true }, [whole], split);
    expect(codes(v)).toEqual(['BLOCK_SOLD_WHOLE']);
    expect(v[0].details).toEqual({ blockNo: 19, plotNos: [101, 102, 103] });
  });

  it('needs a block price while a whole block is available in a priced project', () => {
    const unpricedBlock = { ...whole, price: null };
    const v = pricingViolations({ priced: true }, [unpricedBlock], wholePlots);
    expect(codes(v)).toEqual(['BLOCK_PRICE_REQUIRED']);
    expect(v[0].details).toEqual({ blockNo: 19 });
    // ...but not once it is sold, nor in an unpriced project.
    const sold = wholePlots.map((p) => ({ ...p, status: PlotStatus.SOLD }));
    expect(pricingViolations({ priced: true }, [unpricedBlock], sold)).toEqual(
      [],
    );
    expect(
      pricingViolations({ priced: false }, [unpricedBlock], wholePlots),
    ).toEqual([]);
  });

  it('does not ask a block-sale plot for its own price', () => {
    expect(
      pricingViolations(
        { priced: true },
        [whole],
        wholePlots.map((p) => ({ ...p, price: null })),
      ),
    ).toEqual([]);
  });
});

describe('reservationViolations', () => {
  it('accepts available plots and a complete whole block', () => {
    expect(
      reservationViolations(
        [plot({ id: 1 }), ...wholePlots],
        [open, whole],
        wholePlots,
      ),
    ).toEqual([]);
  });

  it('refuses a plot that is not available', () => {
    const v = reservationViolations(
      [plot({ id: 7, status: PlotStatus.SOLD })],
      [open],
      [],
    );
    expect(codes(v)).toEqual(['PLOT_NOT_AVAILABLE']);
    expect(v[0].details).toEqual({ plotNos: [7] });
  });

  it('refuses part of a block sold whole and names what is missing', () => {
    const v = reservationViolations(
      wholePlots.slice(0, 2),
      [whole],
      wholePlots,
    );
    expect(codes(v)).toEqual(['BLOCK_SOLD_WHOLE']);
    expect(v[0].message).toContain('Block 19');
    expect(v[0].message).toContain('103');
    expect(v[0].details).toEqual({
      blockNo: 19,
      plotNos: [101, 102, 103],
      missingPlotNos: [103],
    });
  });
});

describe('assertNoViolations', () => {
  it('passes when there is nothing wrong', () => {
    expect(() => assertNoViolations([])).not.toThrow();
  });

  it('throws 409 for a plot someone else took, 400 for the rest', () => {
    expect(() =>
      assertNoViolations([
        { code: 'PLOT_NOT_AVAILABLE', message: 'x', details: {} },
      ]),
    ).toThrow(ConflictException);
    expect(() =>
      assertNoViolations([
        { code: 'BLOCK_SOLD_WHOLE', message: 'x', details: {} },
      ]),
    ).toThrow(BadRequestException);
  });

  it('carries the first violation’s details and every message', () => {
    try {
      assertNoViolations([
        { code: 'BLOCK_SOLD_WHOLE', message: 'a', details: { blockNo: 19 } },
        {
          code: 'PLOT_PRICE_REQUIRED',
          message: 'b',
          details: { plotNos: [5] },
        },
      ]);
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toEqual({
        code: 'BLOCK_SOLD_WHOLE',
        message: 'a b',
        errors: ['a', 'b'],
        details: { blockNo: 19 },
      });
    }
  });
});

describe('bulkPrice (halala rounding)', () => {
  it('setPrice converts riyals to halalas, rounding to the halala', () => {
    expect(bulkPrice('setPrice', 950_000, 1)).toBe(95_000_000);
    expect(bulkPrice('setPrice', 1234.567, null)).toBe(123_457);
    expect(bulkPrice('setPrice', 0.005, null)).toBe(1);
    expect(bulkPrice('setPrice', null, 500)).toBeNull();
  });

  it('adjustPercent moves the current price and rounds to the halala', () => {
    // 914,592 SAR + 5% = 960,321.60 SAR exactly.
    expect(bulkPrice('adjustPercent', 5, 91_459_200)).toBe(96_032_160);
    // 333.33 SAR + 10% = 366.663 SAR -> 366.66
    expect(bulkPrice('adjustPercent', 10, 33_333)).toBe(36_666);
    // 1.01 SAR - 2.5% = 0.98475 -> 0.98
    expect(bulkPrice('adjustPercent', -2.5, 101)).toBe(98);
    // 0.15 SAR + 50% = 0.225 -> 0.23 (half rounds up)
    expect(bulkPrice('adjustPercent', 50, 15)).toBe(23);
  });

  it('adjustPercent leaves an unpriced plot unpriced', () => {
    expect(bulkPrice('adjustPercent', 10, null)).toBeNull();
  });

  it('a round trip of whole-number percents stays on whole halalas', () => {
    const up = bulkPrice('adjustPercent', 10, 100_000_00)!;
    expect(Number.isInteger(up)).toBe(true);
    expect(up).toBe(110_000_00);
  });
});
