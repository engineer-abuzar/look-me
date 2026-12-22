import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@creator/db';
import { CreatorTextPostsResponse } from '@creator/api-types';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { DomainErrorFilter } from '../../common/errors/domain-error.filter.js';

const marker = `m2-public-text-${randomUUID()}`;
const email = `${marker}@example.test`;
const password = 'Correct-Post-Password-9!';

describe('M2 public text post flow', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let userId: string;
  let accessToken: string;
  const userIds: string[] = [];
  const postIds: string[] = [];
  const server = () => app.getHttpServer() as Parameters<typeof request>[0];

  beforeAll(async () => {
    process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomUUID() + randomUUID();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalFilters(new DomainErrorFilter());
    await app.init();
    prisma = app.get(PrismaClient);
    redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');

    const registered = await request(server())
      .post('/v1/auth/register')
      .send({
        email,
        displayName: 'Public Text Test',
        password,
        adultConfirmed: true,
      })
      .expect(201);
    userId = (registered.body as { user: { id: string } }).user.id;
    userIds.push(userId);
    accessToken = (registered.body as { accessToken: string }).accessToken;
  });

  beforeEach(async () => {
    await redis.del(`rate-limit:user:${userId}:creator-post`);
    await redis.del(`rate-limit:creator-post-list:${userId}`);
  });

  afterEach(async () => {
    if (postIds.length === 0) return;
    await prisma.outboxEvent.deleteMany({ where: { aggregateId: { in: postIds } } });
    await prisma.post.deleteMany({ where: { id: { in: postIds } } });
    postIds.length = 0;
  });

  afterAll(async () => {
    if (prisma) {
      if (userIds.length > 0) {
        await prisma.creatorProfile.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    }
    if (redis) await redis.quit();
    if (app) await app.close();
  });

  it('publishes a public text post for an active creator and stores an outbox event', async () => {
    await prisma.creatorProfile.create({
      data: {
        userId,
        handle: `post-${randomUUID().slice(0, 8)}`,
        bio: 'Post test',
        about: 'Post test',
        categories: ['Test'],
        status: 'ACTIVE',
      },
    });

    const response = await request(server())
      .post('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ body: '  A public text post  ' })
      .expect(201);
    const postId = (response.body as { id: string }).id;
    postIds.push(postId);
    expect(response.body).toMatchObject({
      id: postId,
      creatorId: userId,
      type: 'TEXT',
      body: 'A public text post',
      access: 'PUBLIC',
      status: 'PUBLISHED',
    });

    await request(server()).get(`/v1/posts/${postId}`).expect(200, response.body);
    const event = await prisma.outboxEvent.findFirst({
      where: { aggregateType: 'Post', aggregateId: postId },
      select: { type: true, payload: true, publishedAt: true },
    });
    expect(event).toMatchObject({
      type: 'post.published',
      payload: { creatorId: userId, access: 'PUBLIC', type: 'TEXT' },
      publishedAt: null,
    });
  });

  it('rejects publishing while the creator profile is pending', async () => {
    await prisma.creatorProfile.update({
      where: { userId },
      data: { status: 'PENDING_VERIFICATION' },
    });
    await request(server())
      .post('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ body: 'Should not publish' })
      .expect(403);
    await request(server())
      .get('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
  });

  it('lists only the active creator’s published public text posts, newest first', async () => {
    await prisma.creatorProfile.upsert({
      where: { userId },
      create: {
        userId,
        handle: `post-${randomUUID().slice(0, 8)}`,
        bio: 'Post test',
        about: 'Post test',
        categories: ['Test'],
        status: 'ACTIVE',
      },
      update: { status: 'ACTIVE' },
    });

    const firstPublishedAt = new Date('2026-12-20T12:00:00.000Z');
    const secondPublishedAt = new Date('2026-12-21T12:00:00.000Z');
    const createPost = async (
      creatorId: string,
      data: {
        type: 'TEXT' | 'VIDEO';
        body: string | null;
        access: 'PUBLIC' | 'MEMBERS';
        status: 'DRAFT' | 'PUBLISHED';
        publishedAt: Date | null;
        deletedAt?: Date;
      },
    ): Promise<void> => {
      const post = await prisma.post.create({
        data: { creatorId, ...data },
        select: { id: true },
      });
      postIds.push(post.id);
    };
    await createPost(userId, {
      type: 'TEXT',
      body: 'An older public post',
      access: 'PUBLIC',
      status: 'PUBLISHED',
      publishedAt: firstPublishedAt,
    });
    await createPost(userId, {
      type: 'TEXT',
      body: 'The newest public post',
      access: 'PUBLIC',
      status: 'PUBLISHED',
      publishedAt: secondPublishedAt,
    });
    await createPost(userId, {
      type: 'TEXT',
      body: 'A member-only post',
      access: 'MEMBERS',
      status: 'PUBLISHED',
      publishedAt: secondPublishedAt,
    });
    await createPost(userId, {
      type: 'VIDEO',
      body: null,
      access: 'PUBLIC',
      status: 'PUBLISHED',
      publishedAt: secondPublishedAt,
    });
    await createPost(userId, {
      type: 'TEXT',
      body: 'A draft post',
      access: 'PUBLIC',
      status: 'DRAFT',
      publishedAt: null,
    });
    await createPost(userId, {
      type: 'TEXT',
      body: 'A deleted post',
      access: 'PUBLIC',
      status: 'PUBLISHED',
      publishedAt: secondPublishedAt,
      deletedAt: new Date('2026-12-22T00:00:00.000Z'),
    });
    const otherRegistered = await request(server())
      .post('/v1/auth/register')
      .send({
        email: `${marker}-other@example.test`,
        displayName: 'Other Creator',
        password,
        adultConfirmed: true,
      })
      .expect(201);
    const otherUserId = (otherRegistered.body as { user: { id: string } }).user.id;
    userIds.push(otherUserId);
    await prisma.creatorProfile.create({
      data: {
        userId: otherUserId,
        handle: `other-${randomUUID().slice(0, 8)}`,
        bio: 'Other creator',
        about: 'Other creator',
        categories: ['Test'],
        status: 'ACTIVE',
      },
    });
    await createPost(otherUserId, {
      type: 'TEXT',
      body: 'Another creator’s post',
      access: 'PUBLIC',
      status: 'PUBLISHED',
      publishedAt: secondPublishedAt,
    });

    const response = await request(server())
      .get('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const page = CreatorTextPostsResponse.parse(response.body);
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBeNull();
    expect(page.items).toMatchObject([
      {
        creatorId: userId,
        body: 'The newest public post',
        access: 'PUBLIC',
        status: 'PUBLISHED',
        publishedAt: secondPublishedAt.toISOString(),
      },
      {
        creatorId: userId,
        body: 'An older public post',
        access: 'PUBLIC',
        status: 'PUBLISHED',
        publishedAt: firstPublishedAt.toISOString(),
      },
    ]);
  });

  it('paginates creator posts with an owner-scoped cursor', async () => {
    await prisma.creatorProfile.upsert({
      where: { userId },
      create: {
        userId,
        handle: `post-${randomUUID().slice(0, 8)}`,
        bio: 'Post test',
        about: 'Post test',
        categories: ['Test'],
        status: 'ACTIVE',
      },
      update: { status: 'ACTIVE' },
    });
    const records = await prisma.post.createManyAndReturn({
      data: Array.from({ length: 51 }, (_, index) => ({
        creatorId: userId,
        type: 'TEXT' as const,
        body: `Page post ${index}`,
        access: 'PUBLIC' as const,
        status: 'PUBLISHED' as const,
        publishedAt: new Date(Date.parse('2026-12-22T00:00:00.000Z') - index * 1000),
      })),
      select: { id: true },
    });
    postIds.push(...records.map(({ id }) => id));

    const firstPage = await request(server())
      .get('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const firstPageBody = CreatorTextPostsResponse.parse(firstPage.body);
    expect(firstPageBody.items).toHaveLength(50);
    expect(firstPageBody.nextCursor).toBe(firstPageBody.items[49]?.id);

    const secondPage = await request(server())
      .get('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .query({ cursor: firstPageBody.nextCursor })
      .expect(200);
    const secondPageBody = CreatorTextPostsResponse.parse(secondPage.body);
    expect(secondPageBody.items).toHaveLength(1);
    expect(secondPageBody.items[0]?.id).not.toBe(firstPageBody.items[49]?.id);
    expect(secondPageBody.nextCursor).toBeNull();

    await request(server())
      .get('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .query({ cursor: 'not-a-valid-cursor' })
      .expect(400);
  });

  it('rejects non-owner and malformed text post requests', async () => {
    await request(server()).post('/v1/creator/posts').send({ body: 'No session' }).expect(401);
    await request(server()).get('/v1/creator/posts').expect(401);
    await request(server())
      .post('/v1/creator/posts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ body: '   ' })
      .expect(400);
  });

  it('does not expose an unknown or missing post anonymously', async () => {
    await request(server()).get(`/v1/posts/${randomUUID()}`).expect(404);
  });
});
