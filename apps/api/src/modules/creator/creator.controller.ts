import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccessTokenGuard } from '../auth/index.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { RateLimit } from '../../common/rate-limiting/rate-limit.decorator.js';
import { RateLimitGuard } from '../../common/rate-limiting/rate-limit.guard.js';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import type { CreatorApplicationResponse, CreatorFollowResponse } from '@creator/api-types';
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

const creatorFollowResponseSchema = {
  type: 'object' as const,
  required: ['creatorId', 'following'],
  properties: {
    creatorId: { type: 'string' as const },
    following: { type: 'boolean' as const },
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

  @Post('creators/:id/follow')
  @HttpCode(200)
  @RateLimit({ scope: 'creator-follow', limit: 10, windowSeconds: 60 })
  @ApiOperation({ summary: 'Follow an active creator' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({
    status: 200,
    description: 'The authenticated user follows the creator; repeated requests are safe',
    schema: creatorFollowResponseSchema,
  })
  @ApiResponse({ status: 401, description: 'Authentication is required' })
  @ApiResponse({ status: 403, description: 'Creator is inactive or the users are blocked' })
  @ApiResponse({ status: 404, description: 'Creator profile was not found' })
  @ApiResponse({ status: 409, description: 'Users cannot follow their own creator profile' })
  @ApiResponse({ status: 429, description: 'Too many follow requests' })
  follow(
    @Param('id') creatorId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<CreatorFollowResponse> {
    return this.creator.follow(request.user!.id, creatorId);
  }

  @Delete('creators/:id/follow')
  @HttpCode(200)
  @RateLimit({ scope: 'creator-follow', limit: 10, windowSeconds: 60 })
  @ApiOperation({ summary: 'Unfollow a creator' })
  @ApiParam({ name: 'id', type: 'string' })
  @ApiResponse({
    status: 200,
    description: 'The authenticated user no longer follows the creator',
    schema: creatorFollowResponseSchema,
  })
  @ApiResponse({ status: 401, description: 'Authentication is required' })
  @ApiResponse({ status: 429, description: 'Too many follow requests' })
  unfollow(
    @Param('id') creatorId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<CreatorFollowResponse> {
    return this.creator.unfollow(request.user!.id, creatorId);
  }
}
