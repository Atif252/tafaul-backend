import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString } from 'class-validator';
import { PaginationParamsDto } from 'src/common/dtos/pagination-params.dto';
import { SaleStatus } from 'src/common/Enums/sale.enum';
import { SALE_ORDER_BY } from '../sales.constants';

export class SalesParamsDto extends PaginationParamsDto {
  @ApiPropertyOptional({ enum: SALE_ORDER_BY, default: 'reservedAt' })
  @IsOptional()
  @IsIn(SALE_ORDER_BY)
  orderBy?: string;

  @ApiPropertyOptional({ enum: SaleStatus })
  @IsOptional()
  @IsEnum(SaleStatus)
  status?: SaleStatus;

  @ApiPropertyOptional({ example: 'imtidad-wali-al-ahd-1' })
  @IsOptional()
  @IsString()
  projectSlug?: string;

  @ApiPropertyOptional({
    description:
      'Sales for this lead (Sales: still only their own sales of it)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  leadId?: number;

  @ApiPropertyOptional({ description: 'Admin only (Sales see their own)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  salespersonId?: number;
}
