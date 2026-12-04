import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
} from 'class-validator';
import { BULK_ACTIONS, BulkAction, MAX_BULK_PLOTS } from '../plots.constants';

/**
 * Select plots by id (plotIds) or a whole block (blockNo), exactly one of the
 * two. `value` depends on the action:
 * - setStatus: 'available' | 'reserved' | 'sold'
 * - setPrice: riyals (> 0), or null to remove prices
 * - adjustPercent: a percentage, e.g. 5 or -2.5 (each price rounded to the
 *   halala; unpriced plots stay unpriced). With blockNo on a block sold whole,
 *   the block's own price moves by the same percentage.
 */
export class BulkPlotsDto {
  @ApiPropertyOptional({ type: [Number], example: [101, 102] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_BULK_PLOTS)
  @Type(() => Number)
  @IsInt({ each: true })
  plotIds?: number[];

  @ApiPropertyOptional({ example: 19, description: 'Block number' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  blockNo?: number;

  @ApiProperty({ enum: BULK_ACTIONS })
  @IsIn(BULK_ACTIONS)
  action: BulkAction;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'number' }],
    nullable: true,
    example: 5,
  })
  // Checked per action in PlotsService.bulk; @Allow keeps it through the
  // whitelist, which strips undecorated properties.
  @Allow()
  value: string | number | null;
}
