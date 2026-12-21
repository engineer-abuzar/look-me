import { Body, Controller, Get, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from '../auth/index.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { RateLimit } from '../../common/rate-limiting/rate-limit.decorator.js';
import { RateLimitGuard } from '../../common/rate-limiting/rate-limit.guard.js';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { CreatorApplicationResponse } from '@creator/api-types';
import { CreatorService } from './creator.service.js';

const applicationBodySchema = {
  type: 'object' as const,
  required: ['handle', 'bio', 'about', 'categories'],
  properties: {
    handle: { type: 'string' as const, minLength: 1 },
    bio: { type: 'string' as const, minLength: 1 },
    about: { type: 'string' as const, minLength: 1 },
    categories: {
      type: 'array' as const,
      minItems: 1,
      items: { type: 'string' as const, minLength: 1 },
    },
  },
  additionalProperties: false,
};

const applicationResponseSchema = {
  type: 'object' as const,
  required: ['handle', 'bio', 'about', 'categories', 'status', 'payoutKycStatus', 'createdAt'],
  properties: {
    handle: { type: 'string' as const },
    bio: { type: 'string' as const, nullable: true },
    about: { type: 'string' as const, nullable: true },
    categories: { type: 'array' as const, items: { type: 'string' as const } },
    status: {
      type: 'string' as const,
      enum: ['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED'],
    },
    payoutKycStatus: {
      type: 'string' as const,
      enum: ['NOT_STARTED', 'PENDING', 'VERIFIED', 'REJECTED'],
    },
    createdAt: { type: 'string' as const, format: 'date-time' },
  },
  additionalProperties: false,
};

@Controller()
@UseGuards(AccessTokenGuard, RateLimitGuard)
@ApiBearerAuth()
export class CreatorController {
  constructor(@Inject(CreatorService) private readonly creator: CreatorService) {}

  @Post('me/creator')
  @RateLimit({ scope: 'creator-profile', limit: 10, windowSeconds: 60 })
  @ApiOperation({ summary: 'Apply to become a creator' })
  @ApiBody({ schema: applicationBodySchema })
  @ApiResponse({
    status: 201,
    description: 'Pending creator application recorded',
    schema: applicationResponseSchema,
  })
  @ApiResponse({ status: 400, description: 'Invalid application details' })
  @ApiResponse({ status: 409, description: 'A creator profile or handle already exists' })
  @ApiResponse({ status: 429, description: 'Too many creator profile requests' })
  apply(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ): Promise<CreatorApplicationResponse> {
    return this.creator.apply(request.user!.id, body);
  }

  @Get('me/creator')
  @RateLimit({ scope: 'creator-profile', limit: 10, windowSeconds: 60 })
  @ApiOperation({ summary: 'Retrieve the authenticated user’s creator application' })
  @ApiResponse({
    status: 200,
    description: 'Creator application and current status',
    schema: applicationResponseSchema,
  })
  @ApiResponse({ status: 404, description: 'No creator application exists' })
  @ApiResponse({ status: 429, description: 'Too many creator profile requests' })
  getApplication(@Req() request: AuthenticatedRequest): Promise<CreatorApplicationResponse> {
    return this.creator.getApplication(request.user!.id);
  }
}
