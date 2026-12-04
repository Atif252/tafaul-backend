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
import { CancelSaleDto } from './dto/cancel-sale.dto';
import { ReserveSaleDto } from './dto/reserve-sale.dto';
import { SalesParamsDto } from './dto/sales-params.dto';
import {
  GetSaleResult,
  GetSalesResult,
  SaleResponseEntity,
} from './sales.interface';
import { SalesService } from './sales.service';

/**
 * Reservations and sales. Sales staff see and complete only their own (the
 * list is scoped by ownerScope(), :id routes by assertOwnership()); only an
 * Admin cancels.
 */
@ApiBearerAuth('access-token')
@ApiTags('sales')
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get()
  @ApiOperation({
    summary:
      'Sales (Sales: their own), filtered by status, project, salesperson, lead',
  })
  async findAll(@Req() req: AuthRequest, @Query() query: SalesParamsDto) {
    const paging = validatePaginationParams(query);
    const orderBy = paging.orderBy ?? 'reservedAt';
    const order = query.order ? paging.order : 'DESC';
    const { count, rows } = await this.salesService.list(req.user, query, {
      ...paging,
      orderBy,
      order,
    });
    return ResponseBuilder.ok<GetSalesResult>(
      {
        data: {
          count,
          offset: paging.offset,
          limit: paging.limit,
          orderBy,
          order,
          sales: rows.map((sale) => new SaleResponseEntity(sale)),
        },
      },
      'Sales fetched successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get(':id')
  @ApiOperation({ summary: 'One sale with its plots' })
  @ApiParam({ name: 'id', type: Number })
  async findOne(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const sale = await this.salesService.findOne(req.user, id);
    return ResponseBuilder.ok<GetSaleResult>(
      { data: { sale: new SaleResponseEntity(sale) } },
      'Sale fetched successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Post()
  @ApiOperation({
    summary:
      'Reserve plots for a buyer (available plots only; a block sold whole is reserved whole)',
  })
  async reserve(@Req() req: AuthRequest, @Body() dto: ReserveSaleDto) {
    const sale = await this.salesService.reserve(req.user, dto);
    return ResponseBuilder.ok<GetSaleResult>(
      { data: { sale: new SaleResponseEntity(sale) } },
      'Plots reserved',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Patch(':id/complete')
  @ApiOperation({ summary: 'Complete a reserved sale: its plots become sold' })
  @ApiParam({ name: 'id', type: Number })
  async complete(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const sale = await this.salesService.complete(req.user, id);
    return ResponseBuilder.ok<GetSaleResult>(
      { data: { sale: new SaleResponseEntity(sale) } },
      'Sale completed',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id/cancel')
  @ApiOperation({
    summary: 'Cancel a reserved sale: its plots become available again',
  })
  @ApiParam({ name: 'id', type: Number })
  async cancel(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelSaleDto,
  ) {
    const sale = await this.salesService.cancel(req.user, id, dto.reason);
    return ResponseBuilder.ok<GetSaleResult>(
      { data: { sale: new SaleResponseEntity(sale) } },
      'Sale cancelled',
    );
  }
}
