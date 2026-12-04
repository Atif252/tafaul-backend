import { Module } from '@nestjs/common';
import { PlotsModule } from '../plots/plots.module';
import { ProjectsModule } from '../projects/projects.module';
import { BlocksController, ProjectBlocksController } from './blocks.controller';
import { BlocksRepository } from './blocks.repository';
import { BlocksService } from './blocks.service';

@Module({
  imports: [ProjectsModule, PlotsModule],
  controllers: [ProjectBlocksController, BlocksController],
  providers: [BlocksService, BlocksRepository],
})
export class BlocksModule {}
