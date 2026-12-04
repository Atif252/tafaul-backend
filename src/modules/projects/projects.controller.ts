import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UserRole } from 'src/common/Enums/user.enum';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { ResponseBuilder } from 'src/shared/response-builder';
import { GetProjectsResult, ProjectResponseEntity } from './projects.interface';
import { ProjectsService } from './projects.service';

@ApiBearerAuth('access-token')
@ApiTags('projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get()
  @ApiOperation({
    summary:
      'Projects with plot counts and area by status, and the available stock value',
  })
  async findAll() {
    const summaries = await this.projectsService.summaries();
    return ResponseBuilder.ok<GetProjectsResult>(
      {
        data: {
          projects: summaries.map((s) => new ProjectResponseEntity(s)),
        },
      },
      'Projects fetched successfully',
    );
  }
}
