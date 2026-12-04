import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthUser } from 'src/common/interface/auth-request.interface';
import { toHalalas } from 'src/common/utils/money';
import { ErrorCode } from 'src/shared/error-codes';
import { PlotsService } from '../plots/plots.service';
import { ProjectsRepository } from '../projects/projects.repository';
import { ProjectsService } from '../projects/projects.service';
import { BlocksRepository } from './blocks.repository';

@Injectable()
export class BlocksService {
  constructor(
    private readonly blocksRepo: BlocksRepository,
    private readonly projectsService: ProjectsService,
    private readonly projectsRepo: ProjectsRepository,
    private readonly plotsService: PlotsService,
  ) {}

  async list(slug: string) {
    const project = await this.projectsService.getBySlug(slug);
    const [blocks, counts] = await Promise.all([
      this.blocksRepo.listByProject(project.id),
      this.blocksRepo.countsByBlock(project.id),
    ]);
    return blocks.map((block) => ({
      block,
      counts: counts.get(block.id) ?? { byStatus: {}, plotsArea: 0 },
    }));
  }

  /**
   * Sets a block-sold-whole's price. Goes through the plots' change path so
   * the same rules hold (a priced project's available whole block must keep a
   * price), and the same log and webhook follow.
   */
  async updatePrice(actor: AuthUser, id: number, priceRiyals: number | null) {
    const block = await this.blocksRepo.findById(id);
    if (!block) {
      throw new NotFoundException({
        code: ErrorCode.BlockNotFound,
        message: 'Block not found',
        details: { blockId: id },
      });
    }
    if (!block.wholeSale && priceRiyals !== null) {
      throw new BadRequestException({
        code: ErrorCode.InvalidInput,
        message: `Block ${block.no} is not sold whole, so it has no block price. Price its plots instead.`,
        details: { blockNo: block.no },
      });
    }
    const project = (await this.projectsRepo.findById(block.projectId))!;
    const price = toHalalas(priceRiyals);

    await this.plotsService.changePlots(
      actor,
      project,
      { blockId: block.id },
      () => ({}),
      {
        setsStatus: false,
        blockPrice: (b) => (b.id === block.id ? price : undefined),
      },
    );

    const [updated, counts] = await Promise.all([
      this.blocksRepo.findById(id),
      this.blocksRepo.countsByBlock(project.id),
    ]);
    return {
      block: updated!,
      counts: counts.get(id) ?? { byStatus: {}, plotsArea: 0 },
    };
  }
}
