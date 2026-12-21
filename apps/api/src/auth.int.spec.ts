import { createHash, randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@creator/db';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { DomainErrorFilter } from './domain-error.filter.js';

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
  const client = (): ReturnType<typeof request> =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);

  beforeAll(async () => {
    process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomUUID() + randomUUID();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalFilters(new DomainErrorFilter());
    await app.init();
    prisma = app.get(PrismaClient);
    redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  });

  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { email: { in: [email, emailTwo] } } });
    if (redis) await redis.quit();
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
    expect(user.refreshTokens[0]?.tokenHash).not.toBe(response.body.refreshToken);
  });

  it('rejects invalid registration fields, missing adult confirmation, and duplicate accounts', async () => {
    await client()
      .post('/v1/auth/register')
      .send({ email: `${marker}-bad@example.test`, displayName: '', password: 'weak', adultConfirmed: true })
      .expect(400);
    await client()
      .post('/v1/auth/register')
      .send({ email: `${marker}-underage@example.test`, displayName: 'No Confirmation', password, adultConfirmed: false })
      .expect(400);
    await client()
      .post('/v1/auth/register')
      .send({ email, displayName: 'Duplicate', password, adultConfirmed: true })
      .expect(409);
  });

  it('uses a generic login failure for unknown accounts and incorrect passwords', async () => {
    const unknown = await client().post('/v1/auth/login').send({ email: emailTwo, password }).expect(401);
    const incorrect = await client().post('/v1/auth/login').send({ email, password: 'Incorrect-Password-10!' }).expect(401);
    expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
    expect(incorrect.body.code).toBe(unknown.body.code);
  });

  it('authenticates the user from a signed token and ignores client role or identity claims', async () => {
    const login = await client().post('/v1/auth/login').send({ email, password }).expect(200);
    const tokens = login.body as Tokens;
    const me = await client()
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .set('x-user-id', 'forged-user')
      .set('x-role', 'SUPER_ADMIN')
      .expect(200);
    expect(me.body).toEqual(tokens.user);
    await client().get('/v1/auth/me').expect(401);
  });

  it('rotates refresh tokens and revokes the session when a rotated token is reused', async () => {
    const first = (await client()
      .post('/v1/auth/login')
      .send({ email, password })
      .expect(200)).body as Tokens;
    const second = (await client()
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(200)).body as Tokens;
    expect(second.refreshToken).not.toBe(first.refreshToken);
    await client()
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(401);
    await client().get('/v1/auth/me').set('Authorization', `Bearer ${second.accessToken}`).expect(401);
    const stored = await prisma.refreshToken.findMany({
      where: { tokenHash: { in: [sha256(first.refreshToken), sha256(second.refreshToken)] } },
    });
    expect(stored.length).toBe(2);
    expect(stored.every((token) => token.revokedAt !== null)).toBe(true);
  });

  it('logout revokes the session and blocks access and subsequent refresh', async () => {
    const tokens = (await client().post('/v1/auth/login').send({ email, password }).expect(200)).body as Tokens;
    await client().post('/v1/auth/logout').set('Authorization', `Bearer ${tokens.accessToken}`).expect(200);
    await client().get('/v1/auth/me').set('Authorization', `Bearer ${tokens.accessToken}`).expect(401);
    await client().post('/v1/auth/refresh').send({ refreshToken: tokens.refreshToken }).expect(401);
  });

  it('blocks restricted users from login and protected requests', async () => {
    const tokens = (await client().post('/v1/auth/login').send({ email, password }).expect(200)).body as Tokens;
    await prisma.user.update({ where: { email }, data: { status: 'SUSPENDED' } });
    await client().post('/v1/auth/login').send({ email, password }).expect(403);
    await client().get('/v1/auth/me').set('Authorization', `Bearer ${tokens.accessToken}`).expect(401);
    await prisma.user.update({ where: { email }, data: { status: 'ACTIVE' } });
  });

  it('keeps two users in independent sessions', async () => {
    await client()
      .post('/v1/auth/register')
      .send({ email: emailTwo, displayName: 'Second Test User', password, adultConfirmed: true })
      .expect(201);
    const first = (await client().post('/v1/auth/login').send({ email, password }).expect(200)).body as Tokens;
    const second = (await client().post('/v1/auth/login').send({ email: emailTwo, password }).expect(200)).body as Tokens;
    expect(first.user.id).not.toBe(second.user.id);
    await client().post('/v1/auth/logout').set('Authorization', `Bearer ${first.accessToken}`).expect(200);
    await client().get('/v1/auth/me').set('Authorization', `Bearer ${second.accessToken}`).expect(200);
  });

  it('enforces the configured per-IP and per-account authentication rate limit', async () => {
    const attempts = await Promise.all(
      Array.from({ length: 11 }, () =>
        client().post('/v1/auth/login').send({ email: emailTwo, password: 'nope' }),
      ),
    );
    expect(attempts.some((attempt) => attempt.status === 429)).toBe(true);
  });
});

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
