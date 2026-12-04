import { Injectable } from '@nestjs/common';
import { col, fn, Op } from 'sequelize';
import { PlotSale, PlotStatus } from 'src/common/Enums/plot.enum';
import { halalasOf } from 'src/common/utils/money';
import { DatabaseService } from 'src/database/database.service';
import { Project, ProjectSummary } from './projects.interface';

@Injectable()
export class ProjectsRepository {
  constructor(private readonly dbService: DatabaseService) {}

  private get models() {
    return this.dbService.getModels();
  }

  async findBySlug(slug: string): Promise<Project | null> {
    const project = await this.models.projectModel.findOne({ where: { slug } });
    return project ? project.toJSON<Project>() : null;
  }

  async findById(id: number): Promise<Project | null> {
    const project = await this.models.projectModel.findByPk(id);
    return project ? project.toJSON<Project>() : null;
  }

  async findAll(): Promise<Project[]> {
    const rows = await this.models.projectModel.findAll({
      order: [['id', 'ASC']],
    });
    return rows.map((r) => r.toJSON<Project>());
  }

  /**
   * Plot counts and area by status, and the value of the available stock, for
   * every project, in three grouped queries.
   */
  async summaries(projects: Project[]): Promise<ProjectSummary[]> {
    if (!projects.length) return [];
    const ids = projects.map((p) => p.id);
    const { plotModel, blockModel } = this.models;

    const byStatus = (await plotModel.findAll({
      attributes: [
        'projectId',
        'status',
        [fn('COUNT', col('id')), 'count'],
        [fn('SUM', col('area')), 'area'],
      ],
      where: { projectId: { [Op.in]: ids } },
      group: ['projectId', 'status'],
      raw: true,
    })) as unknown as {
      projectId: number;
      status: PlotStatus;
      count: number | string;
      area: number | string | null;
    }[];

    // Single plots: their own price.
    const singles = (await plotModel.findAll({
      attributes: ['projectId', [fn('SUM', col('price')), 'value']],
      where: {
        projectId: { [Op.in]: ids },
        status: PlotStatus.AVAILABLE,
        sale: { [Op.ne]: PlotSale.BLOCK },
      },
      group: ['projectId'],
      raw: true,
    })) as unknown as { projectId: number; value: number | string | null }[];

    // Blocks sold whole: the block's price once, if its plots are available
    // (they always share one status; see plots.helper.ts).
    const wholeBlocks = (await plotModel.findAll({
      attributes: ['blockId'],
      where: {
        projectId: { [Op.in]: ids },
        status: PlotStatus.AVAILABLE,
        sale: PlotSale.BLOCK,
      },
      group: ['blockId'],
      raw: true,
    })) as unknown as { blockId: number }[];
    const blocks = wholeBlocks.length
      ? await blockModel.findAll({
          attributes: ['id', 'projectId', 'price'],
          where: { id: { [Op.in]: wholeBlocks.map((b) => b.blockId) } },
          raw: true,
        })
      : [];

    return projects.map((project) => {
      const statusRows = byStatus.filter(
        (r) => Number(r.projectId) === project.id,
      );
      const summary = Object.fromEntries(
        Object.values(PlotStatus).map((status) => {
          const row = statusRows.find((r) => r.status === status);
          return [
            status,
            { count: Number(row?.count ?? 0), area: row?.area ?? 0 },
          ];
        }),
      ) as ProjectSummary['byStatus'];

      let value: number | null = null;
      if (project.priced) {
        value =
          (halalasOf(
            singles.find((s) => Number(s.projectId) === project.id)?.value,
          ) ?? 0) +
          blocks
            .filter((b) => Number(b.projectId) === project.id)
            .reduce((sum, b) => sum + (halalasOf(b.price) ?? 0), 0);
      }
      return { project, byStatus: summary, availableStockValue: value };
    });
  }
}
