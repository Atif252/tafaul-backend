import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Matches,
  Max,
} from 'class-validator';
import {
  mobileValue,
  SAUDI_MOBILE_PATTERN,
  trimValue,
} from '../../leads/leads.helper';
import { MAX_PRICE_RIYALS } from '../../plots/plots.constants';
import { MAX_SALE_PLOTS } from '../sales.constants';

export class ReserveSaleDto {
  @ApiProperty({ example: 'imtidad-wali-al-ahd-1' })
  @IsString()
  projectSlug: string;

  @ApiProperty({
    type: [Number],
    description:
      'Plot ids. A block sold whole must be reserved with every one of its plots.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_SALE_PLOTS)
  @Type(() => Number)
  @IsInt({ each: true })
  plotIds: number[];

  @ApiPropertyOptional({
    description: 'The lead buying (Sales: one assigned to them)',
  })
  @IsOptional()
  @IsInt()
  leadId?: number;

  @ApiProperty({ example: 'محمد العتيبي' })
  @Transform(trimValue)
  @IsString()
  @Length(2, 80)
  buyerName: string;

  @ApiProperty({ example: '0551234567' })
  @Transform(mobileValue)
  @IsString()
  @Matches(SAUDI_MOBILE_PATTERN, {
    message: 'Buyer mobile must be a Saudi mobile number (05XXXXXXXX).',
  })
  buyerMobile: string;

  @ApiPropertyOptional({
    description:
      'Admin only: who made the sale. Defaults to the person recording it.',
  })
  @IsOptional()
  @IsInt()
  salespersonId?: number;

  @ApiPropertyOptional({
    description:
      'Agreed base price in riyals. Defaults to the listed price (plot prices, or the block price for a block sold whole).',
  })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(MAX_PRICE_RIYALS)
  agreedPrice?: number;
}
