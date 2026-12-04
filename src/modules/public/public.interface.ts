import { PlotSale, PlotStatus, PlotUse } from 'src/common/Enums/plot.enum';
import { decimalOf, toRiyals } from 'src/common/utils/money';

/**
 * The public inventory contract (docs/public-api.md). The website parses this
 * with zod (tafaul-real-estate src/types/inventory.ts), so a field is never
 * renamed, removed or retyped here without changing the site first.
 * Prices are riyals; a number is always > 0 or null.
 */
export interface InventoryProject {
  slug: string;
  name: string;
  priced: boolean;
}

export class InventoryBlockEntity {
  no: number;
  wholeSale: boolean;
  price: number | null;

  constructor(block: { no: number; wholeSale: boolean; price: unknown }) {
    this.no = block.no;
    this.wholeSale = Boolean(block.wholeSale);
    this.price = positiveOrNull(toRiyals(block.price));
  }
}

export class InventoryPlotEntity {
  no: number;
  block: number;
  use: PlotUse;
  sale: PlotSale;
  status: PlotStatus;
  area: number | null;
  price: number | null;
  frontage: number | null;

  constructor(plot: {
    no: number;
    use: PlotUse;
    sale: PlotSale;
    status: PlotStatus;
    area: unknown;
    price: unknown;
    frontage: unknown;
    block?: { no: number } | null;
  }) {
    this.no = plot.no;
    this.block = plot.block!.no;
    this.use = plot.use;
    this.sale = plot.sale;
    this.status = plot.status;
    this.area = positiveOrNull(decimalOf(plot.area));
    this.price = positiveOrNull(toRiyals(plot.price));
    this.frontage = positiveOrNull(decimalOf(plot.frontage));
  }
}

/** The site's schema allows positive numbers or null, never 0. */
function positiveOrNull(value: number | null): number | null {
  return value !== null && value > 0 ? value : null;
}

export interface Inventory {
  project: InventoryProject;
  blocks: InventoryBlockEntity[];
  plots: InventoryPlotEntity[];
  /** ISO time of the latest change to the project, a block or a plot. */
  updatedAt: string;
}

export interface InventoryResult {
  data: Inventory;
}
