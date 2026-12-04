import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description:
      'The refresh token. May instead be sent as Authorization: Bearer <refreshToken>.',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
