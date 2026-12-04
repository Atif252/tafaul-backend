import { ApiProperty } from '@nestjs/swagger';
import {
  IsDefined,
  IsNumber,
  IsPositive,
  Max,
  ValidateIf,
} from 'class-validator';
import { MAX_PRICE_RIYALS } from '../../plots/plots.constants';

export class UpdateBlockDto {
  @ApiProperty({
    nullable: true,
    example: 9365082,
    description:
      "The whole block's price in riyals (blocks sold whole only). null removes it.",
  })
  @IsDefined()
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @IsPositive()
  @Max(MAX_PRICE_RIYALS)
  price: number | null;
}
