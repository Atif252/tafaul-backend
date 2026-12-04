import { PlotStatus } from 'src/common/Enums/plot.enum';
import { decimalOf, toRiyals } from 'src/common/utils/money';

export interface Project {
  id: number;
  slug: string;
  name: string;
  priced: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StatusFigures {
  count: number;
  /** Square metres, summed over plots that have an area. */
  area: number;
}

export interface ProjectSummary {
  project: Project;
  byStatus: Record<PlotStatus, { count: number; area: number | string }>;
  /** Halalas; null for a project that is not priced. */
  availableStockValue: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export class ProjectResponseEntity {
  id: number;
  slug: string;
  name: string;
  priced: boolean;
  plots: {
    total: number;
    available: StatusFigures;
    reserved: StatusFigures;
    sold: StatusFigures;
  };
  /**
   * Riyals: the listed value of everything still available (single plots at
   * their price, blocks sold whole at the block's price). Null when the
   * project is not priced.
   */
  availableStockValue: number | null;
  updatedAt: Date;

  constructor(summary: ProjectSummary) {
    const { project, byStatus } = summary;
    const figures = (status: PlotStatus): StatusFigures => ({
      count: Number(byStatus[status]?.count ?? 0),
      area: round2(decimalOf(byStatus[status]?.area) ?? 0),
    });
    const available = figures(PlotStatus.AVAILABLE);
    const reserved = figures(PlotStatus.RESERVED);
    const sold = figures(PlotStatus.SOLD);
    this.id = project.id;
    this.slug = project.slug;
    this.name = project.name;
    this.priced = Boolean(project.priced);
    this.plots = {
      total: available.count + reserved.count + sold.count,
      available,
      reserved,
      sold,
    };
    this.availableStockValue = project.priced
      ? (toRiyals(summary.availableStockValue) ?? 0)
      : null;
    this.updatedAt = project.updatedAt;
  }
}

export interface GetProjectsResult {
  data: { projects: ProjectResponseEntity[] };
}
