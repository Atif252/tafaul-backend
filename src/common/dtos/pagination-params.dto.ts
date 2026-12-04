import { Type } from 'class-transformer';
import {
  IsDate,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Shared list parameters. There is no `orderBy` here: each list DTO that
 * sorts declares its own with an @IsIn allowlist, so a column name from the
 * query never reaches Sequelize unchecked.
 */
export class PaginationParamsDto {
  @ApiPropertyOptional({ example: 0, description: 'Pagination offset' })
  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @Min(0)
  offset?: number;

  @ApiPropertyOptional({ example: 20, description: 'Pagination limit' })
  @Type(() => Number)
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(2000)
  limit?: number;

  @ApiPropertyOptional({ example: 'DESC', enum: ['ASC', 'DESC'] })
  @IsOptional()
  @IsIn(['ASC', 'DESC', 'asc', 'desc'])
  order?: 'ASC' | 'DESC';

  @ApiPropertyOptional({
    example: 'search term',
    description: 'Search keyword',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startDate?: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endDate?: Date;
}
