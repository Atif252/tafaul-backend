import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { trimValue } from '../leads.helper';

export class LeadNoteDto {
  @ApiProperty({ example: 'Called; wants a corner plot in block 3.' })
  @Transform(trimValue)
  @IsString()
  @Length(1, 2000)
  body: string;
}
