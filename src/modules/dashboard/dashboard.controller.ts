import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UserRole } from 'src/common/Enums/user.enum';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { AuthRequest } from 'src/common/interface/auth-request.interface';
import { ResponseBuilder } from 'src/shared/response-builder';
import { DashboardResult } from './dashboard.interface';
import { DashboardService } from './dashboard.service';

@ApiBearerAuth('access-token')
@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get()
  @ApiOperation({
    summary:
      'Overview: plots by status per project, stock value, new leads, your own work; recent activity for Admin',
  })
  async get(@Req() req: AuthRequest) {
    const data = await this.dashboardService.forUser(req.user);
    return ResponseBuilder.ok<DashboardResult>(
      { data },
      'Dashboard fetched successfully',
    );
  }
}
