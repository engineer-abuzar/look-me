import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '@creator/db';

export type PublicTextPostRecord = {
  id: string;
  creatorId: string;
  type: 'TEXT';
  body: string | null;
  access: 'PUBLIC';
  status: 'PUBLISHED';
  publishedAt: Date;
  createdAt: Date;
};

export type CreatorTextPostPage = {
  posts: PublicTextPostRecord[];
  nextCursor: string | null;
};

@Injectable()
export class ContentRepository {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async findActiveCreator(userId: string): Promise<{ userId: string } | null> {
    return this.prisma.creatorProfile.findFirst({
      where: { userId, status: 'ACTIVE' },
      select: { userId: true },
    });
  }

  async publishPublicTextPost(
    creatorId: string,
    body: string,
    publishedAt: Date,
  ): Promise<PublicTextPostRecord> {
    return this.prisma.$transaction(async (tx) => {
      const post = await tx.post.create({
        data: {
          creatorId,
          type: 'TEXT',
          body,
          access: 'PUBLIC',
          status: 'PUBLISHED',
          publishedAt,
        },
        select: {
          id: true,
          creatorId: true,
          type: true,
          body: true,
          access: true,
          status: true,
          publishedAt: true,
          createdAt: true,
        },
      });
      await tx.outboxEvent.create({
        data: {
          type: 'post.published',
          aggregateType: 'Post',
          aggregateId: post.id,
          payload: { creatorId, access: 'PUBLIC', type: 'TEXT' },
        },
      });
      if (!post.publishedAt) throw new Error('Published text post has no publish timestamp');
      return post as PublicTextPostRecord;
    });
  }

  findPublicTextPost(postId: string): Promise<PublicTextPostRecord | null> {
    return this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null, status: 'PUBLISHED', access: 'PUBLIC', type: 'TEXT' },
      select: {
        id: true,
        creatorId: true,
        type: true,
        body: true,
        access: true,
        status: true,
        publishedAt: true,
        createdAt: true,
      },
    }) as Promise<PublicTextPostRecord | null>;
  }

  async findCreatorPublicTextPosts(
    creatorId: string,
    cursor?: string,
  ): Promise<CreatorTextPostPage | null> {
    const where = {
      creatorId,
      deletedAt: null,
      status: 'PUBLISHED' as const,
      access: 'PUBLIC' as const,
      type: 'TEXT' as const,
      body: { not: null },
      publishedAt: { not: null },
    };
    if (
      cursor &&
      !(await this.prisma.post.findFirst({
        where: { ...where, id: cursor },
        select: { id: true },
      }))
    ) {
      return null;
    }
    const pageSize = 50;
    const posts = await this.prisma.post.findMany({
      where,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: pageSize + 1,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        creatorId: true,
        type: true,
        body: true,
        access: true,
        status: true,
        publishedAt: true,
        createdAt: true,
      },
    });
    const hasNextPage = posts.length > pageSize;
    const publicTextPosts: PublicTextPostRecord[] = [];
    for (const post of posts.slice(0, pageSize)) {
      if (post.body === null || post.publishedAt === null) continue;
      publicTextPosts.push({
        ...post,
        type: 'TEXT',
        body: post.body,
        access: 'PUBLIC',
        status: 'PUBLISHED',
        publishedAt: post.publishedAt,
      });
    }
    return {
      posts: publicTextPosts,
      nextCursor: hasNextPage ? (publicTextPosts.at(-1)?.id ?? null) : null,
    };
  }
}
