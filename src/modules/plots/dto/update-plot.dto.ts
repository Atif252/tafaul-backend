import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  Max,
  ValidateIf,
} from 'class-validator';
import { PlotStatus } from 'src/common/Enums/plot.enum';
import { MAX_PRICE_RIYALS } from '../plots.constants';

export class UpdatePlotDto {
  @ApiPropertyOptional({
    nullable: true,
    example: 950000,
    description:
      'Base price in riyals (rounded to the halala). null removes the price.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(MAX_PRICE_RIYALS)
  price?: number | null;

  @ApiPropertyOptional({
    enum: PlotStatus,
    description:
      'Set the status directly. Not allowed on a plot an open reservation holds (complete or cancel the sale instead).',
  })
  @IsOptional()
  @IsEnum(PlotStatus)
  status?: PlotStatus;
}
