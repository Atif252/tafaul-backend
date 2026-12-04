import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { PaginationParamsDto } from 'src/common/dtos/pagination-params.dto';
import { UserRole } from 'src/common/Enums/user.enum';
import { USER_ORDER_BY } from '../users.constants';

export class UsersParamsDto extends PaginationParamsDto {
  @ApiPropertyOptional({ enum: USER_ORDER_BY })
  @IsOptional()
  @IsIn(USER_ORDER_BY)
  orderBy?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';
}
