import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { PlotsController, ProjectPlotsController } from './plots.controller';
import { PlotsRepository } from './plots.repository';
import { PlotsService } from './plots.service';

@Module({
  imports: [ProjectsModule],
  controllers: [ProjectPlotsController, PlotsController],
  providers: [PlotsService, PlotsRepository],
  exports: [PlotsService, PlotsRepository],
})
export class PlotsModule {}
