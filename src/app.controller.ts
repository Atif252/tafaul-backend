import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseBuilder } from './shared/response-builder';

@ApiTags('health')
@Controller()
export class AppController {
  // authz: public - liveness probe for the host; says nothing about the data
  @Get('health')
  @ApiOperation({ summary: 'Liveness probe' })
  health() {
    return ResponseBuilder.ok({ data: { status: 'ok' } }, 'OK');
  }
}
