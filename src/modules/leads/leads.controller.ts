import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UserRole } from 'src/common/Enums/user.enum';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { AuthRequest } from 'src/common/interface/auth-request.interface';
import { ResponseBuilder } from 'src/shared/response-builder';
import { validatePaginationParams } from 'src/shared/validator';
import { AssignLeadDto } from './dto/assign-lead.dto';
import { CreateLeadDto } from './dto/create-lead.dto';
import { LeadNoteDto } from './dto/lead-note.dto';
import { LeadStatusDto } from './dto/lead-status.dto';
import { LeadsParamsDto } from './dto/leads-params.dto';
import {
  GetLeadResult,
  GetLeadsResult,
  LeadDetailResponseEntity,
  LeadResponseEntity,
} from './leads.interface';
import { LeadsService } from './leads.service';

/**
 * Leads. Sales see and work only the leads assigned to them: the list is
 * scoped by ownerScope() and every :id route by assertOwnership().
 */
@ApiBearerAuth('access-token')
@ApiTags('leads')
@Controller('leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get()
  @ApiOperation({
    summary:
      'Leads (Sales: their own), filtered by status, project, assignee and search, with duplicate-mobile counts',
  })
  async findAll(@Req() req: AuthRequest, @Query() query: LeadsParamsDto) {
    const paging = validatePaginationParams(query);
    const orderBy = paging.orderBy ?? 'createdAt';
    const order = query.order ? paging.order : 'DESC';
    const { count, rows } = await this.leadsService.list(req.user, query, {
      ...paging,
      orderBy,
      order,
    });
    return ResponseBuilder.ok<GetLeadsResult>(
      {
        data: {
          count,
          offset: paging.offset,
          limit: paging.limit,
          orderBy,
          order,
          leads: rows.map(
            ({ lead, sameMobile }) => new LeadResponseEntity(lead, sameMobile),
          ),
        },
      },
      'Leads fetched successfully',
    );
  }

  // Declared before ':id' so "export.csv" is not read as an id.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="leads.csv"')
  @Header('Cache-Control', 'no-store')
  @ApiProduces('text/csv')
  @ApiOperation({
    summary:
      'The lead list as CSV (UTF-8 with BOM, opens in Excel); same filters and ownership as GET /leads',
  })
  async exportCsv(@Req() req: AuthRequest, @Query() query: LeadsParamsDto) {
    return this.leadsService.exportCsv(req.user, query);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get(':id')
  @ApiOperation({ summary: 'One lead with its notes' })
  @ApiParam({ name: 'id', type: Number })
  async findOne(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const { lead, sameMobile } = await this.leadsService.findOne(req.user, id);
    return ResponseBuilder.ok<GetLeadResult>(
      { data: { lead: new LeadDetailResponseEntity(lead, sameMobile) } },
      'Lead fetched successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Post()
  @ApiOperation({
    summary: 'Add a lead by hand (Sales: assigned to themselves)',
  })
  async create(@Req() req: AuthRequest, @Body() dto: CreateLeadDto) {
    const { lead, sameMobile } = await this.leadsService.createManual(
      req.user,
      dto,
    );
    return ResponseBuilder.ok<GetLeadResult>(
      { data: { lead: new LeadDetailResponseEntity(lead, sameMobile) } },
      'Lead created',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id/assign')
  @ApiOperation({ summary: 'Assign the lead to a member of staff (or null)' })
  @ApiParam({ name: 'id', type: Number })
  async assign(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignLeadDto,
  ) {
    const { lead, sameMobile } = await this.leadsService.assign(
      req.user,
      id,
      dto.assignedToId,
    );
    return ResponseBuilder.ok<GetLeadResult>(
      { data: { lead: new LeadDetailResponseEntity(lead, sameMobile) } },
      'Lead assigned',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Patch(':id/status')
  @ApiOperation({ summary: "Move the lead's status" })
  @ApiParam({ name: 'id', type: Number })
  async setStatus(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LeadStatusDto,
  ) {
    const { lead, sameMobile } = await this.leadsService.setStatus(
      req.user,
      id,
      dto.status,
    );
    return ResponseBuilder.ok<GetLeadResult>(
      { data: { lead: new LeadDetailResponseEntity(lead, sameMobile) } },
      'Lead status updated',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a lead (soft delete; it stays in the figures)',
  })
  @ApiParam({ name: 'id', type: Number })
  async remove(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    await this.leadsService.remove(req.user, id);
    return ResponseBuilder.ok({ data: { id } }, 'Lead deleted');
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id/anonymise')
  @ApiOperation({
    summary:
      "Remove a lead's personal data (name, mobile, broker, plot, notes, and in its log), keeping its status and assignment",
  })
  @ApiParam({ name: 'id', type: Number })
  async anonymise(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const { lead, sameMobile } = await this.leadsService.anonymise(
      req.user,
      id,
    );
    return ResponseBuilder.ok<GetLeadResult>(
      { data: { lead: new LeadDetailResponseEntity(lead, sameMobile) } },
      'Lead anonymised',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Post(':id/notes')
  @ApiOperation({ summary: 'Add a note to the lead' })
  @ApiParam({ name: 'id', type: Number })
  async addNote(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LeadNoteDto,
  ) {
    const { lead, sameMobile } = await this.leadsService.addNote(
      req.user,
      id,
      dto.body,
    );
    return ResponseBuilder.ok<GetLeadResult>(
      { data: { lead: new LeadDetailResponseEntity(lead, sameMobile) } },
      'Note added',
    );
  }
}
