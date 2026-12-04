import { Body, Controller, Get, Header, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ResponseBuilder } from 'src/shared/response-builder';
import { PublicLeadDto } from '../leads/dto/public-lead.dto';
import { PublicLeadResult } from '../leads/leads.interface';
import { LeadsService } from '../leads/leads.service';
import { InventoryResult } from './public.interface';
import { PublicService } from './public.service';

/**
 * What the public website calls, without a token. The contract is in
 * docs/public-api.md; the site depends on these exact shapes.
 */
@ApiTags('public')
@Controller('public')
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
    private readonly leadsService: LeadsService,
  ) {}

  // authz: public - the website's plot data; only what its pages already show (status, price, area)
  @Get('projects/:slug/inventory')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      "A project's live plot statuses and prices (riyals) for the website",
  })
  @ApiParam({ name: 'slug', example: 'imtidad-wali-al-ahd-1' })
  async inventory(@Param('slug') slug: string) {
    const data = await this.publicService.inventory(slug);
    return ResponseBuilder.ok<InventoryResult>(
      { data },
      'Inventory fetched successfully',
    );
  }

  // authz: public - the website's interest form; held by a per-IP limiter (main.ts), a per-mobile limit and a honeypot
  @Post('leads')
  @ApiOperation({ summary: "The website's interest form" })
  async createLead(@Body() dto: PublicLeadDto) {
    const data = await this.leadsService.createFromForm(dto);
    return ResponseBuilder.ok<PublicLeadResult>(
      { data },
      'Thank you, we will be in touch',
    );
  }
}
