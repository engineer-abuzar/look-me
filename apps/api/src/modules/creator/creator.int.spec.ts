import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@creator/db';
import { Redis } from 'ioredis';
import type { CreatorApplicationResponse } from '@creator/api-types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { DomainErrorFilter } from '../../common/errors/domain-error.filter.js';

interface Session {
  accessToken: string;
  user: { id: string; email: string; displayName: string };
}

describe('M1 authenticated creator application HTTP flow', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  const marker = `m1-creator-${randomUUID()}`;
  const emails: string[] = [];
  const userIds: string[] = [];
  const testIps: string[] = [];
  let requestIp = 0;
  const password = 'Correct-Horse-Battery-9!';
  const applicationInput = {
    handle: 'creator-handle',
    bio: 'A short creator biography',
    about: 'More information about this creator',
    categories: ['art', 'design'],
  };

  const client = (accessToken?: string) => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    requestIp = (requestIp % 200) + 1;
    const ip = `203.0.113.${requestIp}`;
    testIps.push(ip);
    const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
    return {
      get: (path: string) => request(server).get(path).set(headers).set('X-Forwarded-For', ip),
      post: (path: string) => request(server).post(path).set(headers).set('X-Forwarded-For', ip),
    };
  };

  async function registerUser(label: string): Promise<Session> {
    const email = `${marker}-${label}@example.test`;
    emails.push(email);
    const response = await client()
      .post('/v1/auth/register')
      .send({ email, displayName: `Creator ${label}`, password, adultConfirmed: true })
      .expect(201);
    const session = response.body as unknown as Session;
    userIds.push(session.user.id);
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
    if (prisma && emails.length > 0) {
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
    }
    if (redis) {
      const keys = [
        ...emails.map((email) => `auth-rate:account:${email}`),
        ...testIps.map((ip) => `auth-rate:ip:${ip}`),
        ...userIds.map((userId) => `rate-limit:creator-profile:${userId}`),
      ];
      if (keys.length > 0) await redis.del(...keys);
      await redis.quit();
    }
    if (app) await app.close();
  });

  it('creates a pending profile from the authenticated identity and returns its persisted status', async () => {
    await client().get('/v1/me/creator').expect(401);
    const session = await registerUser('pending');
    const invalid = await client(session.accessToken)
      .post('/v1/me/creator')
      .send({
        ...applicationInput,
        status: 'ACTIVE',
        userId: 'forged-user',
        payoutKycStatus: 'VERIFIED',
        providerRef: 'forged-provider-reference',
      })
      .expect(400);
    expect(invalid.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(
      await prisma.creatorProfile.findUnique({ where: { userId: session.user.id } }),
    ).toBeNull();

    const created = await client(session.accessToken)
      .post('/v1/me/creator')
      .send(applicationInput)
      .expect(201);
    const result = created.body as unknown as CreatorApplicationResponse;
    expect(result).toMatchObject({
      ...applicationInput,
      status: 'PENDING_VERIFICATION',
      payoutKycStatus: 'NOT_STARTED',
    });

    const persisted = await prisma.creatorProfile.findUniqueOrThrow({
      where: { userId: session.user.id },
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });
    expect(persisted.status).toBe('PENDING_VERIFICATION');
    expect(persisted.payoutKycStatus).toBe('NOT_STARTED');
    expect(user.status).toBe('ACTIVE');
    expect(await prisma.verificationRecord.count({ where: { userId: session.user.id } })).toBe(0);

    const current = await client(session.accessToken).get('/v1/me/creator').expect(200);
    expect(current.body).toEqual(created.body);
  });

  it('rejects duplicate profiles for one user and handles already owned by another user', async () => {
    const owner = await registerUser('duplicate-owner');
    const other = await registerUser('duplicate-other');
    const duplicateInput = { ...applicationInput, handle: 'duplicate-owner-handle' };
    await client(owner.accessToken).post('/v1/me/creator').send(duplicateInput).expect(201);

    const sameOwner = await client(owner.accessToken)
      .post('/v1/me/creator')
      .send({ ...duplicateInput, handle: 'another-handle' })
      .expect(409);
    expect(sameOwner.body).toMatchObject({ code: 'CREATOR_PROFILE_EXISTS' });

    const sameHandle = await client(other.accessToken)
      .post('/v1/me/creator')
      .send(duplicateInput)
      .expect(409);
    expect(sameHandle.body).toMatchObject({ code: 'CREATOR_HANDLE_TAKEN' });
  });

  it('returns only the authenticated user’s application and reports a missing application', async () => {
    const owner = await registerUser('owner');
    const other = await registerUser('non-owner');
    await client(owner.accessToken)
      .post('/v1/me/creator')
      .send({ ...applicationInput, handle: 'private-profile' })
      .expect(201);

    await client(other.accessToken).get('/v1/me/creator').expect(404);
    const ownApplication = await client(owner.accessToken).get('/v1/me/creator').expect(200);
    expect(ownApplication.body).toMatchObject({ handle: 'private-profile' });
  });

  it('limits creator profile reads and writes to ten requests per minute per user', async () => {
    const session = await registerUser('rate-limited');
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await client(session.accessToken).get('/v1/me/creator').expect(404);
    }
    const limited = await client(session.accessToken).get('/v1/me/creator').expect(429);
    expect(limited.body).toMatchObject({ code: 'RATE_LIMITED' });
  });
});
