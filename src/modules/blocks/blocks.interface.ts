import { PlotStatus } from 'src/common/Enums/plot.enum';
import { decimalOf, toRiyals } from 'src/common/utils/money';

export interface BlockRow {
  id: number;
  projectId: number;
  no: number;
  wholeSale: boolean;
  price: number | string | null;
  area: number | string | null;
  updatedAt: Date;
}

export interface BlockCounts {
  byStatus: Partial<Record<PlotStatus, number>>;
  plotsArea: number | string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export class BlockResponseEntity {
  id: number;
  projectId: number;
  no: number;
  wholeSale: boolean;
  /** Riyals: the whole block's price (blocks sold whole). */
  price: number | null;
  /** Square metres as the plan states it, where it does. */
  area: number | null;
  plotCount: number;
  availableCount: number;
  reservedCount: number;
  soldCount: number;
  /** Square metres, summed over the block's plots. */
  plotsArea: number;
  updatedAt: Date;

  constructor(block: BlockRow, counts: BlockCounts) {
    const count = (s: PlotStatus) => Number(counts.byStatus[s] ?? 0);
    this.id = block.id;
    this.projectId = block.projectId;
    this.no = block.no;
    this.wholeSale = Boolean(block.wholeSale);
    this.price = toRiyals(block.price);
    this.area = decimalOf(block.area);
    this.availableCount = count(PlotStatus.AVAILABLE);
    this.reservedCount = count(PlotStatus.RESERVED);
    this.soldCount = count(PlotStatus.SOLD);
    this.plotCount = this.availableCount + this.reservedCount + this.soldCount;
    this.plotsArea = round2(decimalOf(counts.plotsArea) ?? 0);
    this.updatedAt = block.updatedAt;
  }
}

export interface GetBlocksResult {
  data: { blocks: BlockResponseEntity[] };
}

export interface GetBlockResult {
  data: { block: BlockResponseEntity };
}
