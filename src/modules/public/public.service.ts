import { Injectable } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { ProjectsService } from '../projects/projects.service';
import {
  Inventory,
  InventoryBlockEntity,
  InventoryPlotEntity,
} from './public.interface';

@Injectable()
export class PublicService {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly dbService: DatabaseService,
  ) {}

  /** GET /public/projects/:slug/inventory. 404 PROJECT_NOT_FOUND for an unknown slug. */
  async inventory(slug: string): Promise<Inventory> {
    const project = await this.projectsService.getBySlug(slug);
    const { blockModel, plotModel } = this.dbService.getModels();
    const [blocks, plots] = await Promise.all([
      blockModel.findAll({
        where: { projectId: project.id },
        attributes: ['no', 'wholeSale', 'price', 'updatedAt'],
        order: [['no', 'ASC']],
      }),
      plotModel.findAll({
        where: { projectId: project.id },
        attributes: [
          'no',
          'use',
          'sale',
          'status',
          'area',
          'price',
          'frontage',
          'updatedAt',
        ],
        include: [{ model: blockModel, as: 'block', attributes: ['no'] }],
        order: [['no', 'ASC']],
      }),
    ]);

    const latest = [project, ...blocks, ...plots].reduce(
      (max, row) => Math.max(max, new Date(row.updatedAt).getTime()),
      0,
    );
    return {
      project: {
        slug: project.slug,
        name: project.name,
        priced: Boolean(project.priced),
      },
      blocks: blocks.map((b) => new InventoryBlockEntity(b.toJSON())),
      plots: plots.map((p) => new InventoryPlotEntity(p.toJSON())),
      updatedAt: new Date(latest).toISOString(),
    };
  }
}
