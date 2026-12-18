import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@creator/api-types';

@ApiTags('system')
@Controller('health')
export class HealthController {
  @ApiOkResponse({ description: 'API health' })
  @Get()
  async getHealth(): Promise<HealthResponse> {
    return { status: 'ok', service: 'api' };
  }
}
