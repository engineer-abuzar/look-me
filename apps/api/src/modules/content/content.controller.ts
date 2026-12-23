import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { CreatorTextPostsResponse, TextPostResponse } from '@creator/api-types';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { AccessTokenGuard } from '../auth/index.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { RateLimit } from '../../common/rate-limiting/rate-limit.decorator.js';
import { RateLimitGuard } from '../../common/rate-limiting/rate-limit.guard.js';
import { ContentService } from './content.service.js';

const textPostSchema = {
  type: 'object' as const,
  required: ['id', 'creatorId', 'type', 'body', 'access', 'status', 'publishedAt', 'createdAt'],
  properties: {
    id: { type: 'string' as const },
    creatorId: { type: 'string' as const },
    type: { type: 'string' as const, enum: ['TEXT'] },
    body: { type: 'string' as const },
    access: { type: 'string' as const, enum: ['PUBLIC'] },
    status: { type: 'string' as const, enum: ['PUBLISHED'] },
    publishedAt: { type: 'string' as const, format: 'date-time' },
    createdAt: { type: 'string' as const, format: 'date-time' },
  },
  additionalProperties: false,
};

@Controller()
export class ContentController {
  constructor(@Inject(ContentService) private readonly content: ContentService) {}

  @Post('creator/posts')
  @UseGuards(AccessTokenGuard, RateLimitGuard)
  @ApiBearerAuth()
  @RateLimit({ scope: 'creator-post', limit: 10, windowSeconds: 60 })
  @ApiOperation({ summary: 'Publish a public text post' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['body'],
      properties: { body: { type: 'string', minLength: 1 } },
      additionalProperties: false,
    },
  })
  @ApiResponse({ status: 201, description: 'Public text post published', schema: textPostSchema })
  @ApiResponse({ status: 400, description: 'Invalid text post details' })
  @ApiResponse({ status: 403, description: 'Active creator profile is required' })
  publish(@Body() body: unknown, @Req() request: AuthenticatedRequest): Promise<TextPostResponse> {
    return this.content.publishTextPost(request.user!.id, body);
  }

  @Get('creator/posts')
  @UseGuards(AccessTokenGuard, RateLimitGuard)
  @ApiBearerAuth()
  @RateLimit({ scope: 'creator-post-list', limit: 60, windowSeconds: 60 })
  @ApiOperation({ summary: 'List the authenticated creator’s published public text posts' })
  @ApiQuery({
    name: 'cursor',
    required: false,
    description: 'Post ID cursor for the next page',
    type: 'string',
  })
  @ApiResponse({
    status: 200,
    description: 'Published public text posts owned by the authenticated creator',
    schema: {
      type: 'object',
      required: ['items', 'nextCursor'],
      properties: {
        items: { type: 'array', items: textPostSchema },
        nextCursor: { type: 'string', nullable: true },
      },
      additionalProperties: false,
    },
  })
  @ApiResponse({ status: 401, description: 'Authentication is required' })
  @ApiResponse({ status: 403, description: 'An active creator profile is required' })
  @ApiResponse({ status: 400, description: 'The post cursor is invalid' })
  listCreatorPosts(
    @Req() request: AuthenticatedRequest,
    @Query('cursor') cursor?: string,
  ): Promise<CreatorTextPostsResponse> {
    return this.content.listCreatorPublicTextPosts(request.user!.id, cursor);
  }

  @Get('posts/:postId')
  @ApiOperation({ summary: 'Retrieve a published public text post' })
  @ApiParam({ name: 'postId', type: 'string' })
  @ApiResponse({ status: 200, description: 'Published public text post', schema: textPostSchema })
  @ApiResponse({ status: 404, description: 'Post was not found or is not public' })
  get(@Param('postId') postId: string): Promise<TextPostResponse> {
    return this.content.getPublicTextPost(postId);
  }
}
