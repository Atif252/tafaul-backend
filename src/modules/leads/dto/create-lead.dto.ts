import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  BROKER_PATTERN,
  mobileValue,
  optionalText,
  SAUDI_MOBILE_PATTERN,
  trimValue,
} from '../leads.helper';

/** A lead typed in by staff (a phone call, a walk-in). */
export class CreateLeadDto {
  @ApiProperty({ example: 'محمد العتيبي' })
  @Transform(trimValue)
  @IsString()
  @Length(2, 80)
  name: string;

  @ApiProperty({ example: '0551234567' })
  @Transform(mobileValue)
  @IsString()
  @Matches(SAUDI_MOBILE_PATTERN, {
    message: 'Mobile must be a Saudi mobile number (05XXXXXXXX).',
  })
  mobile: string;

  @ApiPropertyOptional({ example: 'imtidad-wali-al-ahd-1' })
  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(60)
  projectSlug?: string;

  @ApiPropertyOptional({ example: '56' })
  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(60)
  plotText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(20)
  @Matches(BROKER_PATTERN, {
    message: 'Broker licence may only contain letters, digits and dashes.',
  })
  broker?: string;

  @ApiPropertyOptional({
    description:
      'Admin only: who follows it up. A Sales user is always assigned their own leads.',
  })
  @IsOptional()
  @IsInt()
  assignedToId?: number;

  @ApiPropertyOptional({ description: 'A first note' })
  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(2000)
  note?: string;
}
