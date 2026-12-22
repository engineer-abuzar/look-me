import { randomBytes, randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@creator/db';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { DomainErrorFilter } from '../../common/errors/domain-error.filter.js';
import { decryptTotpSecret, totpCodeAt } from './admin-totp.js';
import { provisionAdminAccount } from './admin-provisioning.js';

const marker = `m1-admin-auth-${randomUUID()}`;
const adminEmail = `${marker}@example.test`;
const unknownEmail = `${marker}-unknown@example.test`;
const userEmail = `${marker}-user@example.test`;
const adminPassword = 'Correct-Admin-Password-9!';
const userPassword = 'Correct-User-Password-9!';

describe('M1 administrator authentication HTTP flow', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let adminId: string;
  let totpSecret: string;
  let authenticatorUri: string;
  let requestIp = 0;

  const client = () => {
    requestIp = (requestIp % 200) + 1;
    const ip = `198.51.100.${requestIp}`;
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    return {
      get: (path: string) => request(server).get(path).set('X-Forwarded-For', ip),
      post: (path: string) => request(server).post(path).set('X-Forwarded-For', ip),
    };
  };

  beforeAll(async () => {
    process.env.AUTH_ACCESS_TOKEN_SECRET ??= randomUUID() + randomUUID();
    process.env.ADMIN_SESSION_SECRET ??= randomUUID() + randomUUID();
    process.env.ADMIN_TOTP_ENCRYPTION_KEY ??= randomBytes(32).toString('hex');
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
    const admin = await provisionAdminAccount(prisma, {
      email: adminEmail,
      password: adminPassword,
      role: 'SUPPORT',
    });
    adminId = admin.id;
    totpSecret = admin.totpSecret;
    authenticatorUri = admin.authenticatorUri;
  });

  beforeEach(async () => {
    if (redis) {
      await redis.del(
        `admin-auth-rate:account:${adminEmail}`,
        `admin-auth-rate:account:${unknownEmail}`,
      );
    }
  });

  afterAll(async () => {
    if (prisma) {
      if (adminId) await prisma.adminSession.deleteMany({ where: { adminId } });
      await prisma.adminUser.deleteMany({ where: { email: adminEmail } });
      await prisma.user.deleteMany({ where: { email: userEmail } });
    }
    if (redis) {
      await redis.del(
        ...Array.from({ length: 200 }, (_, index) => `admin-auth-rate:ip:198.51.100.${index + 1}`),
        `admin-auth-rate:account:${adminEmail}`,
        `admin-auth-rate:account:${unknownEmail}`,
      );
      await redis.quit();
    }
    if (app) await app.close();
  });

  it('issues a separate eight-hour HTTP-only session only after password and TOTP succeed', async () => {
    const response = await client()
      .post('/v1/admin/auth/login')
      .send({
        email: adminEmail,
        password: adminPassword,
        totpCode: totpCodeAt(totpSecret, new Date()),
      })
      .expect(200);
    const setCookie = cookieHeader(response);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/v1/admin');
    expect(setCookie).toContain('Max-Age=28800');
    expect(response.body).toEqual({ admin: { id: adminId, email: adminEmail } });
    expect(response.body).not.toHaveProperty('accessToken');

    await client()
      .get('/v1/admin/auth/session')
      .set('Cookie', cookieValue(setCookie))
      .expect(200, { admin: { id: adminId, email: adminEmail } });
  });

  it('provisions an Argon2id password and encrypted generated TOTP secret', async () => {
    const stored = await prisma.adminUser.findUniqueOrThrow({
      where: { id: adminId },
      select: { passwordHash: true, totpSecretEncrypted: true },
    });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.passwordHash).not.toBe(adminPassword);
    expect(stored.totpSecretEncrypted).not.toContain(totpSecret);
    if (stored.totpSecretEncrypted === null) throw new Error('TOTP secret was not persisted');
    expect(decryptTotpSecret(stored.totpSecretEncrypted)).toBe(totpSecret);
    expect(totpSecret).toMatch(/^[A-Z2-7]{32}$/);
    const setupUri = new URL(authenticatorUri);
    expect(setupUri.protocol).toBe('otpauth:');
    expect(setupUri.searchParams.get('secret')).toBe(totpSecret);
  });

  it('rejects unknown administrators, incorrect passwords, and invalid MFA codes', async () => {
    await client()
      .post('/v1/admin/auth/login')
      .send({ email: unknownEmail, password: adminPassword, totpCode: '000000' })
      .expect(401);
    await client()
      .post('/v1/admin/auth/login')
      .send({
        email: adminEmail,
        password: 'Incorrect-Admin-Password-8!',
        totpCode: totpCodeAt(totpSecret, new Date()),
      })
      .expect(401);
    await client()
      .post('/v1/admin/auth/login')
      .send({
        email: adminEmail,
        password: adminPassword,
        totpCode: invalidTotpCode(totpSecret),
      })
      .expect(401);
  });

  it('rejects normal user bearer sessions on protected administrator endpoints', async () => {
    const registered = await client()
      .post('/v1/auth/register')
      .send({
        email: userEmail,
        displayName: 'M1 Admin Boundary Test',
        password: userPassword,
        adultConfirmed: true,
      })
      .expect(201);
    const userAccessToken = (registered.body as { accessToken?: unknown }).accessToken;
    if (typeof userAccessToken !== 'string') {
      throw new Error('Normal user access token was not returned');
    }
    await client()
      .get('/v1/admin/auth/session')
      .set('Authorization', `Bearer ${userAccessToken}`)
      .expect(401);
  });

  it('rejects expired and revoked administrator sessions', async () => {
    const expiredCookie = await signIn();
    await prisma.adminSession.update({
      where: { id: sessionId(expiredCookie) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await client().get('/v1/admin/auth/session').set('Cookie', expiredCookie).expect(401);

    const revokedCookie = await signIn();
    await prisma.adminSession.update({
      where: { id: sessionId(revokedCookie) },
      data: { revokedAt: new Date() },
    });
    await client().get('/v1/admin/auth/session').set('Cookie', revokedCookie).expect(401);
  });

  it('logout revokes the database session and clears the browser cookie', async () => {
    const cookie = await signIn();
    const session = await prisma.adminSession.findUniqueOrThrow({
      where: { id: sessionId(cookie) },
    });
    const response = await client()
      .post('/v1/admin/auth/logout')
      .set('Cookie', cookie)
      .expect(200, { loggedOut: true });
    expect(cookieHeader(response)).toContain('creator_admin_session=;');
    expect(cookieHeader(response)).toContain('Expires=Thu, 01 Jan 1970');
    const revoked = await prisma.adminSession.findUniqueOrThrow({ where: { id: session.id } });
    expect(revoked.revokedAt).toBeInstanceOf(Date);
    await client().get('/v1/admin/auth/session').set('Cookie', cookie).expect(401);
  });

  async function signIn(): Promise<string> {
    const response = await client()
      .post('/v1/admin/auth/login')
      .send({
        email: adminEmail,
        password: adminPassword,
        totpCode: totpCodeAt(totpSecret, new Date()),
      })
      .expect(200);
    return cookieValue(cookieHeader(response));
  }
});

function cookieHeader(response: { headers: { 'set-cookie'?: string | string[] } }): string {
  const headers = response.headers['set-cookie'];
  const value = Array.isArray(headers) ? headers[0] : headers;
  if (typeof value !== 'string') throw new Error('Administrator session cookie was not set');
  return value;
}

function cookieValue(header: string): string {
  const value = header.split(';', 1)[0];
  if (!value) throw new Error('Administrator session cookie is empty');
  return value;
}

function sessionId(cookie: string): string {
  const value = cookie.split('=', 2)[1]?.split('.', 1)[0];
  if (!value) throw new Error('Administrator session cookie is invalid');
  return value;
}

function invalidTotpCode(secret: string): string {
  const now = new Date();
  const validCodes = new Set(
    [-60, -30, 0, 30, 60].map((offset) =>
      totpCodeAt(secret, new Date(now.getTime() + offset * 1000)),
    ),
  );
  for (let candidate = 0; candidate < 1_000_000; candidate += 1) {
    const code = String(candidate).padStart(6, '0');
    if (!validCodes.has(code)) return code;
  }
  throw new Error('Could not generate an invalid TOTP code');
}
