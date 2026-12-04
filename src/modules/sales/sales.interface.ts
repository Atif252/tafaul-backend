import { LeadStatus } from 'src/common/Enums/lead.enum';
import { PlotStatus } from 'src/common/Enums/plot.enum';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { toRiyals } from 'src/common/utils/money';
import { PaginationParams } from 'src/shared/api.interfaces';

export interface SaleRow {
  id: number;
  projectId: number;
  leadId: number | null;
  buyerName: string;
  buyerMobile: string;
  salespersonId: number;
  createdById: number;
  agreedPrice: number | string | null;
  status: SaleStatus;
  reservedAt: Date;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  project?: { id: number; slug: string; name: string } | null;
  lead?: {
    id: number;
    name: string;
    mobile: string;
    status: LeadStatus;
  } | null;
  salesperson?: { id: number; name: string } | null;
  createdBy?: { id: number; name: string } | null;
  salePlots?: {
    plotId: number;
    listedPrice: number | string | null;
    plot?: {
      id: number;
      no: number;
      status: PlotStatus;
      block?: { no: number } | null;
    } | null;
  }[];
}

export class SaleResponseEntity {
  id: number;
  status: SaleStatus;
  project: { id: number; slug: string; name: string } | null;
  lead: { id: number; name: string; mobile: string; status: LeadStatus } | null;
  buyerName: string;
  buyerMobile: string;
  salesperson: { id: number; name: string } | null;
  createdBy: { id: number; name: string } | null;
  /** Riyals. */
  agreedPrice: number | null;
  plots: {
    id: number;
    no: number | null;
    block: number | null;
    status: PlotStatus | null;
    /** Riyals: the plot's price when it was reserved. */
    listedPrice: number | null;
  }[];
  reservedAt: Date;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;

  constructor(sale: SaleRow) {
    this.id = sale.id;
    this.status = sale.status;
    this.project = sale.project
      ? {
          id: sale.project.id,
          slug: sale.project.slug,
          name: sale.project.name,
        }
      : null;
    this.lead = sale.lead
      ? {
          id: sale.lead.id,
          name: sale.lead.name,
          mobile: sale.lead.mobile,
          status: sale.lead.status,
        }
      : null;
    this.buyerName = sale.buyerName;
    this.buyerMobile = sale.buyerMobile;
    this.salesperson = sale.salesperson
      ? { id: sale.salesperson.id, name: sale.salesperson.name }
      : null;
    this.createdBy = sale.createdBy
      ? { id: sale.createdBy.id, name: sale.createdBy.name }
      : null;
    this.agreedPrice = toRiyals(sale.agreedPrice);
    this.plots = (sale.salePlots ?? [])
      .map((sp) => ({
        id: sp.plotId,
        no: sp.plot?.no ?? null,
        block: sp.plot?.block?.no ?? null,
        status: sp.plot?.status ?? null,
        listedPrice: toRiyals(sp.listedPrice),
      }))
      .sort((a, b) => (a.no ?? 0) - (b.no ?? 0));
    this.reservedAt = sale.reservedAt;
    this.completedAt = sale.completedAt ?? null;
    this.cancelledAt = sale.cancelledAt ?? null;
    this.cancelReason = sale.cancelReason ?? null;
    this.createdAt = sale.createdAt;
    this.updatedAt = sale.updatedAt;
  }
}

export interface GetSalesResult {
  data: Omit<PaginationParams, 'search' | 'startDate' | 'endDate'> & {
    sales: SaleResponseEntity[];
  };
}

export interface GetSaleResult {
  data: { sale: SaleResponseEntity };
}
