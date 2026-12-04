import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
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

/**
 * The site's interest form, as its Server Action forwards it. Same rules as
 * the site's zod schema, so nothing the form accepts is refused here.
 */
export class PublicLeadDto {
  @ApiProperty({ example: 'محمد العتيبي' })
  @Transform(trimValue)
  @IsString()
  @Length(2, 80, { message: 'Name must be 2 to 80 characters.' })
  name: string;

  @ApiProperty({
    example: '0551234567',
    description:
      'Saudi mobile. Arabic-Indic or Persian digits, spaces and dashes are accepted and normalised.',
  })
  @Transform(mobileValue)
  @IsString()
  @Matches(SAUDI_MOBILE_PATTERN, {
    message: 'Mobile must be a Saudi mobile number (05XXXXXXXX).',
  })
  mobile: string;

  @ApiPropertyOptional({ example: '1100012345', description: 'FAL licence' })
  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(20, { message: 'Broker licence must be at most 20 characters.' })
  @Matches(BROKER_PATTERN, {
    message: 'Broker licence may only contain letters, digits and dashes.',
  })
  broker?: string;

  @ApiPropertyOptional({
    example: 'imtidad-wali-al-ahd-1',
    description:
      "The page's project slug. Stored when it matches a project, otherwise ignored.",
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(60)
  project?: string;

  @ApiPropertyOptional({
    example: '56',
    description: 'The plot or block they named, free text',
  })
  @IsOptional()
  @Transform(optionalText)
  @IsString()
  @MaxLength(60, { message: 'Plot must be at most 60 characters.' })
  plot?: string;

  @ApiProperty({
    description: 'The exact consent wording the person ticked',
  })
  @IsString()
  @IsNotEmpty({ message: 'Consent is required.' })
  @MaxLength(2000)
  consentText: string;

  @ApiPropertyOptional({
    description:
      'Honeypot. People never see it; a non-empty value is accepted with 201 and discarded.',
  })
  @IsOptional()
  @IsString()
  website?: string;
}
