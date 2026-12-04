import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UserRole } from 'src/common/Enums/user.enum';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { AuthRequest } from 'src/common/interface/auth-request.interface';
import { ResponseBuilder } from 'src/shared/response-builder';
import { validatePaginationParams } from 'src/shared/validator';
import { BulkPlotsDto } from './dto/bulk-plots.dto';
import { PlotsParamsDto } from './dto/plots-params.dto';
import { UpdatePlotDto } from './dto/update-plot.dto';
import {
  BulkPlotsResult,
  GetPlotResult,
  GetPlotsResult,
  PlotDetailResponseEntity,
  PlotResponseEntity,
} from './plots.interface';
import { PlotsService } from './plots.service';

@ApiBearerAuth('access-token')
@ApiTags('plots')
@Controller('projects/:slug/plots')
export class ProjectPlotsController {
  constructor(private readonly plotsService: PlotsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get()
  @ApiOperation({
    summary:
      "A project's plots, filtered by ids, block, status, use, sale, area and price range; search by plot number",
  })
  @ApiParam({ name: 'slug', example: 'imtidad-wali-al-ahd-1' })
  async findAll(@Param('slug') slug: string, @Query() query: PlotsParamsDto) {
    const paging = validatePaginationParams(query);
    const orderBy = paging.orderBy ?? 'no';
    const { count, rows } = await this.plotsService.list(slug, query, {
      ...paging,
      orderBy,
    });
    return ResponseBuilder.ok<GetPlotsResult>(
      {
        data: {
          count,
          offset: paging.offset,
          limit: paging.limit,
          orderBy,
          order: paging.order,
          plots: rows.map((row) => new PlotResponseEntity(row)),
        },
      },
      'Plots fetched successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Post('bulk')
  @ApiOperation({
    summary:
      'Set the status, set the price, or move prices by a percentage, on a selection or a whole block',
  })
  @ApiParam({ name: 'slug', example: 'imtidad-wali-al-ahd-1' })
  async bulk(
    @Req() req: AuthRequest,
    @Param('slug') slug: string,
    @Body() dto: BulkPlotsDto,
  ) {
    const result = await this.plotsService.bulk(req.user, slug, dto);
    return ResponseBuilder.ok<BulkPlotsResult>(
      {
        data: {
          matched: result.matched,
          changed: result.changed,
          plots: result.plots.map((row) => new PlotResponseEntity(row)),
        },
      },
      `${result.changed} plot(s) changed`,
    );
  }
}

@ApiBearerAuth('access-token')
@ApiTags('plots')
@Controller('plots')
export class PlotsController {
  constructor(private readonly plotsService: PlotsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get(':id')
  @ApiOperation({
    summary: 'One plot, its open reservation if any, and its change history',
  })
  @ApiParam({ name: 'id', type: Number })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const { plot, openSale, history } = await this.plotsService.findOne(id);
    return ResponseBuilder.ok<GetPlotResult>(
      { data: { plot: new PlotDetailResponseEntity(plot, openSale, history) } },
      'Plot fetched successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id')
  @ApiOperation({
    summary:
      "Change a plot's price and/or status (checked against the site's catalogue rules)",
  })
  @ApiParam({ name: 'id', type: Number })
  async update(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePlotDto,
  ) {
    const plot = await this.plotsService.update(req.user, id, dto);
    return ResponseBuilder.ok(
      { data: { plot: new PlotResponseEntity(plot) } },
      'Plot updated',
    );
  }
}
