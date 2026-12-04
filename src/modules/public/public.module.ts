import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { ProjectsModule } from '../projects/projects.module';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';

@Module({
  imports: [ProjectsModule, LeadsModule],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
