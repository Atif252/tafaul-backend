import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { UserRole } from 'src/common/Enums/user.enum';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { riyadhDateBounds } from 'src/common/utils/riyadh-time';
import { DatabaseService } from 'src/database/database.service';
import { ResponseBuilder } from 'src/shared/response-builder';
import { validatePaginationParams } from 'src/shared/validator';
import {
  ActivityLogResponseEntity,
  GetActivityLogsResult,
} from './activity-log.interface';
import { ActivityLogService } from './activity-log.service';
import { ActivityLogParamsDto } from './dto/activity-log-params.dto';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A bare date means the whole Riyadh day, both ends included. Parsed as-is it
 * is UTC midnight, which drops the last day and shifts the first by three
 * hours. Full timestamps pass through. Read from the raw query: the
 * validation pipe has already turned the typed fields into Dates, losing
 * whether a time was given.
 */
export function wholeRiyadhDays(
  rawStart: unknown,
  rawEnd: unknown,
  parsed: { startDate?: Date; endDate?: Date },
): { startDate?: Date; endDate?: Date } {
  let { startDate, endDate } = parsed;
  if (typeof rawStart === 'string' && DATE_ONLY.test(rawStart)) {
    startDate = riyadhDateBounds(rawStart).start;
  }
  if (typeof rawEnd === 'string' && DATE_ONLY.test(rawEnd)) {
    endDate = riyadhDateBounds(rawEnd).end;
  }
  return { startDate, endDate };
}

@ApiBearerAuth('access-token')
@ApiTags('activity-logs')
@Controller('activity-logs')
export class ActivityLogController {
  constructor(
    private readonly activityLogService: ActivityLogService,
    private readonly dbService: DatabaseService,
  ) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Get()
  @ApiOperation({ summary: 'Get activity logs (admin only)' })
  async findAll(@Query() query: ActivityLogParamsDto, @Req() req: Request) {
    const { offset, limit, order, ...parsed } = validatePaginationParams(query);
    const { startDate, endDate } = wholeRiyadhDays(
      req.query.startDate,
      req.query.endDate,
      parsed,
    );
    // Newest first unless the caller asked otherwise.
    const sortOrder = query.order ? order : 'DESC';

    let projectId: number | undefined;
    if (query.projectSlug) {
      const project = await this.dbService
        .getModels()
        .projectModel.findOne({ where: { slug: query.projectSlug } });
      // An unknown slug matches nothing, rather than silently every project.
      projectId = project?.id ?? -1;
    }

    const { count, rows } = await this.activityLogService.findAll(
      {
        actorId: query.actorId,
        action: query.action,
        entityType: query.entityType,
        entityId: query.entityId,
        projectId,
        startDate,
        endDate,
      },
      offset,
      limit ?? 50,
      sortOrder,
    );

    return ResponseBuilder.ok<GetActivityLogsResult>(
      {
        data: {
          count,
          offset,
          limit: limit ?? 50,
          order: sortOrder,
          activityLogs: rows.map((row) => new ActivityLogResponseEntity(row)),
        },
      },
      'Activity logs fetched successfully',
    );
  }
}
