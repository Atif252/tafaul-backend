import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/common/Enums/activity-log.enum';
import { PaginationParamsDto } from 'src/common/dtos/pagination-params.dto';

export class ActivityLogParamsDto extends PaginationParamsDto {
  @ApiPropertyOptional({ description: 'Filter by actor (user) ID' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  actorId?: number;

  @ApiPropertyOptional({
    enum: ActivityAction,
    description: 'Filter by action type',
  })
  @IsOptional()
  @IsEnum(ActivityAction)
  action?: ActivityAction;

  @ApiPropertyOptional({
    enum: ActivityEntityType,
    description: 'Filter by entity type',
  })
  @IsOptional()
  @IsEnum(ActivityEntityType)
  entityType?: ActivityEntityType;

  @ApiPropertyOptional({
    description: 'Filter by entity ID (use with entityType)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  entityId?: number;

  @ApiPropertyOptional({
    description: 'Only rows about this project (e.g. imtidad-wali-al-ahd-1)',
  })
  @IsOptional()
  @IsString()
  projectSlug?: string;
}
