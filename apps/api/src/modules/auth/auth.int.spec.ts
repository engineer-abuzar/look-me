import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@creator/db';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { DomainErrorFilter } from '../../common/errors/domain-error.filter.js';

interface Tokens {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; displayName: string };
}

describe('M1 user registration and authentication HTTP flow', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  const marker = `m1-auth-${randomUUID()}`;
  const email = `${marker}@example.test`;
  const emailTwo = `${marker}-two@example.test`;
  const password = 'Correct-Horse-Battery-9!';
  let requestIp = 0;
  const client = () => {
    requestIp = (requestIp % 200) + 1;
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const ip = `198.51.100.${requestIp}`;
    return {
      get: (path: string) => request(server).get(path).set('X-Forwarded-For', ip),
      post: (path: string) => request(server).post(path).set('X-Forwarded-For', ip),
    };
  };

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

  beforeEach(async () => {
    if (redis) {
      await redis.del(
        `auth-rate:account:${email}`,
        `auth-rate:account:${emailTwo}`,
        'auth-rate:ip:198.51.100.240',
      );
    }
  });

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { email: { in: [email, emailTwo] } } });
    if (redis) {
      const ipKeys = Array.from(
        { length: 200 },
        (_, index) => `auth-rate:ip:198.51.100.${index + 1}`,
      );
      await redis.del(...ipKeys, `auth-rate:account:${email}`, `auth-rate:account:${emailTwo}`);
      await redis.quit();
    }
    if (app) await app.close();
  });

  it('registers an adult-confirming user, persists a local Argon2id identity, and returns tokens', async () => {
    const response = await client()
      .post('/v1/auth/register')
      .send({ email, displayName: 'M1 Test User', password, adultConfirmed: true })
      .expect(201);

    expect(response.body).toMatchObject({
      accessTokenExpiresIn: 900,
      refreshTokenExpiresIn: 2_592_000,
      user: { email, displayName: 'M1 Test User' },
    });
    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { identities: true, refreshTokens: true },
    });
    expect(user.adultConfirmedAt).toBeInstanceOf(Date);
    expect(user.identities).toHaveLength(1);
    expect(user.identities[0]?.passwordHash).not.toBe(password);
    expect(user.identities[0]?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.refreshTokens).toHaveLength(1);
    const responseBody = response.body as unknown as { refreshToken: string };
    expect(user.refreshTokens[0]?.tokenHash).not.toBe(responseBody.refreshToken);
  });

  it('rejects invalid registration fields, missing adult confirmation, and duplicate accounts', async () => {
    await client()
      .post('/v1/auth/register')
      .send({
        email: `${marker}-bad@example.test`,
        displayName: '',
        password: 'weak',
        adultConfirmed: true,
      })
      .expect(400);
    await client()
      .post('/v1/auth/register')
      .send({
        email: `${marker}-underage@example.test`,
        displayName: 'No Confirmation',
        password,
        adultConfirmed: false,
      })
      .expect(400);
    await client()
      .post('/v1/auth/register')
      .send({ email, displayName: 'Duplicate', password, adultConfirmed: true })
      .expect(409);
  });

  it('uses a generic login failure for unknown accounts and incorrect passwords', async () => {
    const unknown = await client()
      .post('/v1/auth/login')
      .send({ email: emailTwo, password })
      .expect(401);
    const incorrect = await client()
      .post('/v1/auth/login')
      .send({ email, password: 'Incorrect-Password-10!' })
      .expect(401);
    const unknownBody = unknown.body as unknown as { code: string };
    const incorrectBody = incorrect.body as unknown as { code: string };
    expect(unknownBody.code).toBe('INVALID_CREDENTIALS');
    expect(incorrectBody.code).toBe(unknownBody.code);
  });

  it('authenticates the user from a signed token and ignores client role or identity claims', async () => {
    const login = await client().post('/v1/auth/login').send({ email, password }).expect(200);
    const tokens = login.body as Tokens;
    const me = await client()
      .get('/v1/me')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .set('x-user-id', 'forged-user')
      .set('x-role', 'SUPER_ADMIN')
      .expect(200);
    expect(me.body).toEqual(tokens.user);
    await client().get('/v1/me').expect(401);
  });

  it('rejects expired access tokens', async () => {
    const claims = Buffer.from(
      JSON.stringify({ sub: 'expired-user', sid: 'expired-session', iat: 1, exp: 2 }),
    ).toString('base64url');
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const content = `${header}.${claims}`;
    const signature = createHmac('sha256', process.env.AUTH_ACCESS_TOKEN_SECRET ?? '')
      .update(content)
      .digest('base64url');
    await client().get('/v1/me').set('Authorization', `Bearer ${content}.${signature}`).expect(401);
  });

  it('rotates refresh tokens and revokes the session when a rotated token is reused', async () => {
    const first = (await client().post('/v1/auth/login').send({ email, password }).expect(200))
      .body as Tokens;
    const second = (
      await client().post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }).expect(200)
    ).body as Tokens;
    expect(second.refreshToken).not.toBe(first.refreshToken);
    await client().post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }).expect(401);
    await client().get('/v1/me').set('Authorization', `Bearer ${second.accessToken}`).expect(401);
    const stored = await prisma.refreshToken.findMany({
      where: { tokenHash: { in: [sha256(first.refreshToken), sha256(second.refreshToken)] } },
    });
    expect(stored.length).toBe(2);
    expect(stored.every((token) => token.revokedAt !== null)).toBe(true);
  });

  it('allows only one concurrent refresh and revokes the session on reuse', async () => {
    const first = (await client().post('/v1/auth/login').send({ email, password }).expect(200))
      .body as Tokens;
    const attempts = await Promise.all([
      client().post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }),
      client().post('/v1/auth/refresh').send({ refreshToken: first.refreshToken }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 200)).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 401)).toHaveLength(1);
    const winner = attempts.find((attempt) => attempt.status === 200)?.body as Tokens;
    await client().get('/v1/me').set('Authorization', `Bearer ${winner.accessToken}`).expect(401);
  });

  it('logout revokes the session and blocks access and subsequent refresh', async () => {
    const tokens = (await client().post('/v1/auth/login').send({ email, password }).expect(200))
      .body as Tokens;
    await client().post('/v1/auth/logout').send({ refreshToken: tokens.refreshToken }).expect(200);
    await client().get('/v1/me').set('Authorization', `Bearer ${tokens.accessToken}`).expect(401);
    await client().post('/v1/auth/refresh').send({ refreshToken: tokens.refreshToken }).expect(401);
  });

  it('blocks restricted users from login and protected requests', async () => {
    const tokens = (await client().post('/v1/auth/login').send({ email, password }).expect(200))
      .body as Tokens;
    await prisma.user.update({ where: { email }, data: { status: 'SUSPENDED' } });
    await client().post('/v1/auth/login').send({ email, password }).expect(403);
    await client().get('/v1/me').set('Authorization', `Bearer ${tokens.accessToken}`).expect(401);
    await prisma.user.update({ where: { email }, data: { status: 'ACTIVE' } });
  });

  it('keeps two users in independent sessions', async () => {
    await client()
      .post('/v1/auth/register')
      .send({ email: emailTwo, displayName: 'Second Test User', password, adultConfirmed: true })
      .expect(201);
    const first = (await client().post('/v1/auth/login').send({ email, password }).expect(200))
      .body as Tokens;
    const second = (
      await client().post('/v1/auth/login').send({ email: emailTwo, password }).expect(200)
    ).body as Tokens;
    expect(first.user.id).not.toBe(second.user.id);
    await client().post('/v1/auth/logout').send({ refreshToken: first.refreshToken }).expect(200);
    await client().get('/v1/me').set('Authorization', `Bearer ${second.accessToken}`).expect(200);
  });

  it('enforces the configured per-IP and per-account authentication rate limit', async () => {
    requestIp = 240;
    const attempts = await Promise.all(
      Array.from({ length: 11 }, () =>
        client()
          .post('/v1/auth/login')
          .set('X-Forwarded-For', '198.51.100.240')
          .send({ email, password: 'nope' }),
      ),
    );
    expect(attempts.some((attempt) => attempt.status === 429)).toBe(true);
  });
});

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
