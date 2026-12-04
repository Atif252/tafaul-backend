import { Injectable } from '@nestjs/common';
import { col, fn } from 'sequelize';
import { PlotStatus } from 'src/common/Enums/plot.enum';
import { DatabaseService } from 'src/database/database.service';
import { BlockCounts, BlockRow } from './blocks.interface';

@Injectable()
export class BlocksRepository {
  constructor(private readonly dbService: DatabaseService) {}

  private get models() {
    return this.dbService.getModels();
  }

  async listByProject(projectId: number): Promise<BlockRow[]> {
    const rows = await this.models.blockModel.findAll({
      where: { projectId },
      order: [['no', 'ASC']],
    });
    return rows.map((r) => r.toJSON<BlockRow>());
  }

  async findById(id: number): Promise<BlockRow | null> {
    const row = await this.models.blockModel.findByPk(id);
    return row ? row.toJSON<BlockRow>() : null;
  }

  /** Plot counts by status and plot area, per block of a project. */
  async countsByBlock(projectId: number): Promise<Map<number, BlockCounts>> {
    const rows = (await this.models.plotModel.findAll({
      attributes: [
        'blockId',
        'status',
        [fn('COUNT', col('id')), 'count'],
        [fn('SUM', col('area')), 'area'],
      ],
      where: { projectId },
      group: ['blockId', 'status'],
      raw: true,
    })) as unknown as {
      blockId: number;
      status: PlotStatus;
      count: number | string;
      area: number | string | null;
    }[];
    const counts = new Map<number, BlockCounts>();
    for (const row of rows) {
      const entry = counts.get(Number(row.blockId)) ?? {
        byStatus: {},
        plotsArea: 0,
      };
      entry.byStatus[row.status] = Number(row.count);
      entry.plotsArea = Number(entry.plotsArea) + Number(row.area ?? 0);
      counts.set(Number(row.blockId), entry);
    }
    return counts;
  }
}
