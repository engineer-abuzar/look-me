import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { TextPostResponse } from '@creator/api-types';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse } from '@nestjs/swagger';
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

  @Get('posts/:postId')
  @ApiOperation({ summary: 'Retrieve a published public text post' })
  @ApiResponse({ status: 200, description: 'Published public text post', schema: textPostSchema })
  @ApiResponse({ status: 404, description: 'Post was not found or is not public' })
  get(@Param('postId') postId: string): Promise<TextPostResponse> {
    return this.content.getPublicTextPost(postId);
  }
}
