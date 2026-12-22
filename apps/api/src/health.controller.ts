import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@creator/api-types';

@ApiTags('system')
@Controller()
export class HealthController {
  @ApiOperation({ summary: 'Confirm the API is responding' })
  @ApiOkResponse({ description: 'API is responding' })
  @Get()
  getRoot(): HealthResponse {
    return { status: 'ok', service: 'api' };
  }

  @ApiOperation({ summary: 'API health' })
  @ApiOkResponse({ description: 'API health' })
  @Get('health')
  getHealth(): HealthResponse {
    return { status: 'ok', service: 'api' };
  }
}
