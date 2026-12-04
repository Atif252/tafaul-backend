import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { trimValue } from '../../leads/leads.helper';

export class CancelSaleDto {
  @ApiProperty({ example: 'Buyer withdrew' })
  @Transform(trimValue)
  @IsString()
  @Length(1, 500)
  reason: string;
}
