import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@creator/db';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
  let postId: string | undefined;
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
    accessToken = (registered.body as { accessToken: string }).accessToken;
  });

  beforeEach(async () => {
    await redis.del(`rate-limit:user:${userId}:creator-post`);
  });

  afterAll(async () => {
    if (prisma) {
      if (postId) {
        await prisma.outboxEvent.deleteMany({ where: { aggregateId: postId } });
        await prisma.post.deleteMany({ where: { id: postId } });
      }
      await prisma.creatorProfile.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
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
    postId = (response.body as { id: string }).id;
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
  });

  it('rejects non-owner and malformed text post requests', async () => {
    await request(server()).post('/v1/creator/posts').send({ body: 'No session' }).expect(401);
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
