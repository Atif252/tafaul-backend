import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
} from 'class-validator';
import { PaginationParamsDto } from 'src/common/dtos/pagination-params.dto';
import { PlotSale, PlotStatus, PlotUse } from 'src/common/Enums/plot.enum';
import { MAX_PLOT_IDS, PLOT_ORDER_BY } from '../plots.constants';

/** "1,2,3" (or ids=1&ids=2) → [1, 2, 3]; anything not a number fails @IsInt. */
const idList = ({ value }: { value: unknown }) =>
  (Array.isArray(value) ? value : String(value).split(','))
    .map((v) => String(v).trim())
    .filter((v) => v !== '')
    .map(Number);

export class PlotsParamsDto extends PaginationParamsDto {
  @ApiPropertyOptional({ enum: PLOT_ORDER_BY, default: 'no' })
  @IsOptional()
  @IsIn(PLOT_ORDER_BY)
  orderBy?: string;

  @ApiPropertyOptional({
    description: `Plot ids, comma-separated (at most ${MAX_PLOT_IDS})`,
    example: '101,102,103',
    type: String,
  })
  @IsOptional()
  @Transform(idList)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_PLOT_IDS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids?: number[];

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
