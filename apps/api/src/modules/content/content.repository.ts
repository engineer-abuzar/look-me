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
}
