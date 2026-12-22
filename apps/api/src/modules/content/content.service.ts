import { Inject, Injectable } from '@nestjs/common';
import {
  CreateTextPostRequest,
  CreatorTextPostsQuery,
  CreatorTextPostsResponse,
  TextPostResponse,
} from '@creator/api-types';
import { DomainError } from '@creator/domain';
import type { Clock } from '@creator/domain';
import { CLOCK } from '../../infrastructure/clock.token.js';
import { ContentRepository, type PublicTextPostRecord } from './content.repository.js';

@Injectable()
export class ContentService {
  constructor(
    @Inject(ContentRepository) private readonly repository: ContentRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async publishTextPost(userId: string, input: unknown): Promise<TextPostResponse> {
    const parsed = CreateTextPostRequest.safeParse(input);
    if (!parsed.success) {
      throw new DomainError('VALIDATION_FAILED', 400, 'Text post details are invalid');
    }
    const creator = await this.repository.findActiveCreator(userId);
    if (!creator) {
      throw new DomainError(
        'CREATOR_PROFILE_NOT_ACTIVE',
        403,
        'An active creator profile is required to publish posts',
      );
    }
    const post = await this.repository.publishPublicTextPost(
      creator.userId,
      parsed.data.body,
      this.clock.now(),
    );
    return toTextPostResponse(post);
  }

  async getPublicTextPost(postId: string): Promise<TextPostResponse> {
    const post = await this.repository.findPublicTextPost(postId);
    if (!post) {
      throw new DomainError('POST_NOT_FOUND', 404, 'Published public text post was not found');
    }
    return toTextPostResponse(post);
  }

  async listCreatorPublicTextPosts(
    userId: string,
    inputCursor: unknown,
  ): Promise<CreatorTextPostsResponse> {
    const creator = await this.repository.findActiveCreator(userId);
    if (!creator) {
      throw new DomainError(
        'CREATOR_PROFILE_NOT_ACTIVE',
        403,
        'An active creator profile is required to view creator posts',
      );
    }
    const parsedCursor = CreatorTextPostsQuery.safeParse(
      inputCursor === undefined ? {} : { cursor: inputCursor },
    );
    if (!parsedCursor.success) {
      throw new DomainError('VALIDATION_FAILED', 400, 'The post cursor is invalid');
    }
    const page = await this.repository.findCreatorPublicTextPosts(
      creator.userId,
      parsedCursor.data.cursor,
    );
    if (!page) {
      throw new DomainError('VALIDATION_FAILED', 400, 'The post cursor is invalid');
    }
    return CreatorTextPostsResponse.parse({
      items: page.posts.map(toTextPostResponse),
      nextCursor: page.nextCursor,
    });
  }
}

function toTextPostResponse(post: PublicTextPostRecord): TextPostResponse {
  if (!post.body) {
    throw new Error('Text post body is missing');
  }
  return TextPostResponse.parse({
    id: post.id,
    creatorId: post.creatorId,
    type: post.type,
    body: post.body,
    access: post.access,
    status: post.status,
    publishedAt: post.publishedAt.toISOString(),
    createdAt: post.createdAt.toISOString(),
  });
}
