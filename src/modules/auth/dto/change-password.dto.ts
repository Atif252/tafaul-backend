import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({
    description:
      'Current password (the temporary one, for an account that must change it).',
    example: 'OldPassw0rd!',
  })
  @IsNotEmpty()
  @IsString()
  currentPassword: string;

  @ApiProperty({
    description: 'New password (8 to 72 characters)',
    example: 'NewPassword123!',
  })
  @IsNotEmpty()
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  // bcrypt reads only the first 72 bytes; longer would silently be truncated.
  @MaxLength(72, { message: 'Password must be at most 72 characters long' })
  newPassword: string;
}
