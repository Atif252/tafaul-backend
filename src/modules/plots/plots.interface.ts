import { PlotSale, PlotStatus, PlotUse } from 'src/common/Enums/plot.enum';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { decimalOf, halalasOf, toRiyals } from 'src/common/utils/money';
import { PaginationParams } from 'src/shared/api.interfaces';
import { ActivityLogResponseEntity } from '../activity-log/activity-log.interface';
import { RulePlot } from './plots.helper';

/** A plot row as loaded, with its block when included. */
export interface PlotRow {
  id: number;
  projectId: number;
  blockId: number;
  no: number;
  use: PlotUse;
  sale: PlotSale;
  status: PlotStatus;
  area: number | string | null;
  price: number | string | null;
  frontage: number | string | null;
  sides: unknown;
  createdAt: Date;
  updatedAt: Date;
  block?: { id: number; no: number; wholeSale: boolean } | null;
}

export function toRulePlot(row: PlotRow): RulePlot {
  return {
    id: row.id,
    no: row.no,
    blockId: row.blockId,
    sale: row.sale,
    status: row.status,
    price: halalasOf(row.price),
  };
}

const sides = (value: unknown) => {
  if (typeof value !== 'string') return value ?? null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

/** A plot as the admin API shows it. Prices in riyals. */
export class PlotResponseEntity {
  id: number;
  projectId: number;
  no: number;
  blockId: number;
  block: number | null;
  /** The plot's block is sold whole: it moves only with the whole block. */
  wholeSaleBlock: boolean;
  use: PlotUse;
  sale: PlotSale;
  status: PlotStatus;
  area: number | null;
  price: number | null;
  frontage: number | null;
  sides: {
    north?: number;
    south?: number;
    east?: number;
    west?: number;
  } | null;
  updatedAt: Date;

  constructor(row: PlotRow) {
    this.id = row.id;
    this.projectId = row.projectId;
    this.no = row.no;
    this.blockId = row.blockId;
    this.block = row.block?.no ?? null;
    this.wholeSaleBlock =
      Boolean(row.block?.wholeSale) || row.sale === PlotSale.BLOCK;
    this.use = row.use;
    this.sale = row.sale;
    this.status = row.status;
    this.area = decimalOf(row.area);
    this.price = toRiyals(row.price);
    this.frontage = decimalOf(row.frontage);
    this.sides = sides(row.sides);
    this.updatedAt = row.updatedAt;
  }
}

export interface OpenSaleRef {
  id: number;
  status: SaleStatus;
  salespersonId: number;
  reservedAt: Date;
}

export class PlotDetailResponseEntity extends PlotResponseEntity {
  /** The reservation holding the plot, if any. */
  openSale: OpenSaleRef | null;
  /** Price and status changes, newest first. */
  history: ActivityLogResponseEntity[];

  constructor(row: PlotRow, openSale: OpenSaleRef | null, history: any[]) {
    super(row);
    this.openSale = openSale;
    this.history = history.map((h) => new ActivityLogResponseEntity(h));
  }
}

export interface GetPlotsResult {
  data: Omit<PaginationParams, 'search' | 'startDate' | 'endDate'> & {
    plots: PlotResponseEntity[];
  };
}

export interface GetPlotResult {
  data: { plot: PlotDetailResponseEntity };
}

export interface BulkPlotsResult {
  data: {
    /** Plots whose price or status actually changed. */
    changed: number;
    /** Plots selected. */
    matched: number;
    plots: PlotResponseEntity[];
  };
}
