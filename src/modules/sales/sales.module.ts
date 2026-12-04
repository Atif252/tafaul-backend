import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { PlotsModule } from '../plots/plots.module';
import { ProjectsModule } from '../projects/projects.module';
import { SalesController } from './sales.controller';
import { SalesRepository } from './sales.repository';
import { SalesService } from './sales.service';

@Module({
  imports: [ProjectsModule, PlotsModule, LeadsModule],
  controllers: [SalesController],
  providers: [SalesService, SalesRepository],
})
export class SalesModule {}
