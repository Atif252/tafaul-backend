import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString } from 'class-validator';
import { PaginationParamsDto } from 'src/common/dtos/pagination-params.dto';
import { LeadSource, LeadStatus } from 'src/common/Enums/lead.enum';
import { LEAD_ORDER_BY } from '../leads.constants';

export class LeadsParamsDto extends PaginationParamsDto {
  @ApiPropertyOptional({ enum: LEAD_ORDER_BY, default: 'createdAt' })
  @IsOptional()
  @IsIn(LEAD_ORDER_BY)
  orderBy?: string;

  @ApiPropertyOptional({ enum: LeadStatus })
  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  @ApiPropertyOptional({ enum: LeadSource })
  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @ApiPropertyOptional({ example: 'imtidad-wali-al-ahd-1' })
  @IsOptional()
  @IsString()
  projectSlug?: string;

  @ApiPropertyOptional({
    description:
      'Admin only (Sales always see their own). 0 = leads nobody is assigned to.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assignedToId?: number;
}
