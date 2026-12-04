import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
} from 'class-validator';
import { PaginationParamsDto } from 'src/common/dtos/pagination-params.dto';
import { PlotSale, PlotStatus, PlotUse } from 'src/common/Enums/plot.enum';
import { PLOT_ORDER_BY } from '../plots.constants';

export class PlotsParamsDto extends PaginationParamsDto {
  @ApiPropertyOptional({ enum: PLOT_ORDER_BY, default: 'no' })
  @IsOptional()
  @IsIn(PLOT_ORDER_BY)
  orderBy?: string;

  @ApiPropertyOptional({ description: 'Block number' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  block?: number;

  @ApiPropertyOptional({ enum: PlotStatus })
  @IsOptional()
  @IsEnum(PlotStatus)
  status?: PlotStatus;

  @ApiPropertyOptional({ enum: PlotUse })
  @IsOptional()
  @IsEnum(PlotUse)
  use?: PlotUse;

  @ApiPropertyOptional({ enum: PlotSale })
  @IsOptional()
  @IsEnum(PlotSale)
  sale?: PlotSale;

  @ApiPropertyOptional({ description: 'Square metres' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  areaMin?: number;

  @ApiPropertyOptional({ description: 'Square metres' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  areaMax?: number;

  @ApiPropertyOptional({ description: 'Riyals' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceMin?: number;

  @ApiPropertyOptional({ description: 'Riyals' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceMax?: number;
}
