import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@creator/db';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { DomainErrorFilter } from '../../common/errors/domain-error.filter.js';

interface Session {
  accessToken: string;
  user: { id: string; email: string; displayName: string };
}

describe('creator follow API', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  const marker = `follow-${randomUUID()}`;
  const emails: string[] = [];
  const userIds: string[] = [];
  const testIps: string[] = [];
  let requestIp = 0;
  const password = 'Correct-Horse-Battery-9!';

  const client = (accessToken?: string) => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    requestIp = (requestIp % 200) + 1;
    const ip = `203.0.113.${requestIp}`;
    testIps.push(ip);
    const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
    return {
      delete: (path: string) =>
        request(server).delete(path).set(headers).set('X-Forwarded-For', ip),
      post: (path: string) => request(server).post(path).set(headers).set('X-Forwarded-For', ip),
    };
  };

  async function registerUser(label: string): Promise<Session> {
    const email = `${marker}-${label}@example.test`;
    emails.push(email);
    const response = await client()
      .post('/v1/auth/register')
      .send({ email, displayName: label, password, adultConfirmed: true })
      .expect(201);
    const session = response.body as unknown as Session;
    userIds.push(session.user.id);
    return session;
  }

  async function registerCreator(label: string): Promise<Session> {
    const session = await registerUser(label);
    await prisma.creatorProfile.create({
      data: {
        userId: session.user.id,
        handle: `${marker}-${label}`,
        categories: [],
        status: 'ACTIVE',
      },
    });
    return session;
  }

  beforeAll(async () => {
    process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomUUID() + randomUUID();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    const expressApp = app.getHttpAdapter().getInstance() as unknown as {
      set(name: string, value: string): void;
    };
    expressApp.set('trust proxy', 'loopback');
    app.setGlobalPrefix('v1');
    app.useGlobalFilters(new DomainErrorFilter());
    await app.init();
    prisma = app.get(PrismaClient);
    redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  });

  afterAll(async () => {
    if (prisma && userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (redis) {
      const keys = [
        ...emails.map((email) => `auth-rate:account:${email}`),
        ...testIps.map((ip) => `auth-rate:ip:${ip}`),
        ...userIds.map((userId) => `rate-limit:creator-follow:${userId}`),
      ];
      if (keys.length > 0) await redis.del(...keys);
      await redis.quit();
    }
    if (app) await app.close();
  });

  it('requires authentication and an existing creator profile', async () => {
    await client().post('/v1/creators/any-creator/follow').expect(401);
    await client().delete('/v1/creators/any-creator/follow').expect(401);

    const follower = await registerUser('follower');
    const missing = await client(follower.accessToken)
      .post('/v1/creators/missing-creator/follow')
      .expect(404);
    expect(missing.body).toMatchObject({ code: 'CREATOR_PROFILE_NOT_FOUND' });
  });

  it('rejects following a creator profile that is not active', async () => {
    const follower = await registerUser('inactive-profile-follower');
    const pending = await registerCreator('target-pending');
    await prisma.creatorProfile.update({
      where: { userId: pending.user.id },
      data: { status: 'PENDING_VERIFICATION' },
    });

    const response = await client(follower.accessToken)
      .post(`/v1/creators/${pending.user.id}/follow`)
      .expect(403);
    expect(response.body).toMatchObject({ code: 'CREATOR_PROFILE_NOT_ACTIVE' });
  });

  it('rejects following a creator whose account is restricted', async () => {
    const follower = await registerUser('restricted-account-follower');
    const restricted = await registerCreator('target-restricted');
    await prisma.user.update({
      where: { id: restricted.user.id },
      data: { status: 'SUSPENDED' },
    });

    const response = await client(follower.accessToken)
      .post(`/v1/creators/${restricted.user.id}/follow`)
      .expect(403);
    expect(response.body).toMatchObject({ code: 'ACCOUNT_RESTRICTED' });
  });

  it('rejects self-follow and blocked pairs', async () => {
    const self = await registerCreator('self');
    const selfFollow = await client(self.accessToken)
      .post(`/v1/creators/${self.user.id}/follow`)
      .expect(409);
    expect(selfFollow.body).toMatchObject({ code: 'INVALID_STATE' });

    const follower = await registerUser('blocked-follower');
    const blocksFollower = await registerCreator('blocks-follower');
    await prisma.block.create({
      data: { blockerId: blocksFollower.user.id, blockedId: follower.user.id },
    });
    const blockedByCreator = await client(follower.accessToken)
      .post(`/v1/creators/${blocksFollower.user.id}/follow`)
      .expect(403);
    expect(blockedByCreator.body).toMatchObject({ code: 'BLOCKED' });

    const followerBlocks = await registerCreator('follower-blocks');
    await prisma.block.create({
      data: { blockerId: follower.user.id, blockedId: followerBlocks.user.id },
    });
    const creatorBlockedByFollower = await client(follower.accessToken)
      .post(`/v1/creators/${followerBlocks.user.id}/follow`)
      .expect(403);
    expect(creatorBlockedByFollower.body).toMatchObject({ code: 'BLOCKED' });
  });

  it('derives the follower from the session and safely handles concurrent duplicate requests', async () => {
    const follower = await registerUser('authenticated-follower');
    const otherUser = await registerUser('forged-follower');
    const creator = await registerCreator('concurrent-target');
    const path = `/v1/creators/${creator.user.id}/follow`;

    const [first, second] = await Promise.all([
      client(follower.accessToken).post(path).send({ followerId: otherUser.user.id }),
      client(follower.accessToken).post(path).send({ followerId: otherUser.user.id }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body).toEqual({ creatorId: creator.user.id, following: true });
    expect(second.body).toEqual({ creatorId: creator.user.id, following: true });
    const follows = await prisma.follow.findMany({
      where: { creatorId: creator.user.id },
    });
    expect(follows).toHaveLength(1);
    expect(follows[0]?.followerId).toBe(follower.user.id);
  });

  it('makes repeated unfollows safe even when the creator is no longer active', async () => {
    const follower = await registerUser('unfollow-user');
    const creator = await registerCreator('unfollow-target');
    const path = `/v1/creators/${creator.user.id}/follow`;

    await client(follower.accessToken).post(path).expect(200);
    await prisma.creatorProfile.update({
      where: { userId: creator.user.id },
      data: { status: 'SUSPENDED' },
    });

    const first = await client(follower.accessToken).delete(path).expect(200);
    const repeated = await client(follower.accessToken).delete(path).expect(200);
    expect(first.body).toEqual({ creatorId: creator.user.id, following: false });
    expect(repeated.body).toEqual(first.body);
    expect(await prisma.follow.count({ where: { followerId: follower.user.id } })).toBe(0);
  });
});
