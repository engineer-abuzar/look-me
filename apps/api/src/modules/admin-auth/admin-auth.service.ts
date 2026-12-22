import { Inject, Injectable } from '@nestjs/common';
import { AdminLoginRequest, AdminAuthSessionResponse } from '@creator/api-types';
import { DomainError } from '@creator/domain';
import type { Clock } from '@creator/domain';
import argon2 from 'argon2';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Redis } from 'ioredis';
import { CLOCK } from '../../infrastructure/clock.token.js';
import { REDIS } from '../../infrastructure/redis.token.js';
import { ADMIN_SESSION_TTL_SECONDS } from './admin-auth.constants.js';
import { AdminAuthRepository } from './admin-auth.repository.js';
import { decryptTotpSecret, verifyTotpCode } from './admin-totp.js';

const MAX_LOGIN_REQUESTS_PER_MINUTE = 10;
const DUMMY_PASSWORD_HASH = argon2.hash(randomBytes(32).toString('hex'));

export interface AdminPrincipal {
  id: string;
  email: string;
  sessionId: string;
}

@Injectable()
export class AdminAuthService {
  constructor(
    @Inject(AdminAuthRepository) private readonly repository: AdminAuthRepository,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async login(
    input: unknown,
    ip: string,
  ): Promise<{ cookie: string; response: AdminAuthSessionResponse }> {
    const parsed = AdminLoginRequest.safeParse(input);
    if (!parsed.success) {
      throw new DomainError(
        'VALIDATION_FAILED',
        400,
        'Administrator credentials or authenticator code are invalid',
      );
    }
    await this.limitLogin(ip, parsed.data.email);

    const admin = await this.repository.findAdminByEmail(parsed.data.email);
    const passwordHash = admin?.passwordHash ?? (await DUMMY_PASSWORD_HASH);
    const passwordMatches = await argon2
      .verify(passwordHash, parsed.data.password)
      .catch(() => false);
    if (!admin || admin.status !== 'ACTIVE' || !admin.totpSecretEncrypted || !passwordMatches) {
      throw invalidCredentials();
    }

    const secret = decryptTotpSecret(admin.totpSecretEncrypted);
    if (!verifyTotpCode(secret, parsed.data.totpCode, this.clock.now())) {
      throw invalidCredentials();
    }

    const signingSecret = sessionSecret();
    const now = this.clock.now();
    const sessionId = await this.repository.createSession({
      adminId: admin.id,
      ip,
      createdAt: now,
      expiresAt: new Date(now.getTime() + ADMIN_SESSION_TTL_SECONDS * 1000),
    });
    return {
      cookie: signSession(sessionId, signingSecret),
      response: AdminAuthSessionResponse.parse({
        admin: { id: admin.id, email: admin.email },
      }),
    };
  }

  async authenticate(cookie: string): Promise<AdminPrincipal> {
    const sessionId = verifySession(cookie);
    if (!sessionId) throw unauthenticated();
    const session = await this.repository.findActiveSession(sessionId, this.clock.now());
    if (!session || session.admin.status !== 'ACTIVE') throw unauthenticated();
    return {
      id: session.admin.id,
      email: session.admin.email,
      sessionId: session.id,
    };
  }

  async logout(cookie: string | undefined): Promise<void> {
    if (!cookie) return;
    const sessionId = verifySession(cookie);
    if (sessionId) await this.repository.revokeSession(sessionId, this.clock.now());
  }

  private async limitLogin(ip: string, email: string): Promise<void> {
    for (const key of [`ip:${ip}`, `account:${email}`]) {
      const count = await this.redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        `admin-auth-rate:${key}`,
      );
      if (Number(count) > MAX_LOGIN_REQUESTS_PER_MINUTE) {
        throw new DomainError('RATE_LIMITED', 429, 'Too many administrator sign-in attempts');
      }
    }
  }
}

function signSession(sessionId: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(sessionId).digest('base64url');
  return `${sessionId}.${signature}`;
}

function verifySession(value: string): string | null {
  const separator = value.lastIndexOf('.');
  if (separator <= 0 || separator === value.length - 1) return null;
  const sessionId = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  const expected = createHmac('sha256', sessionSecret()).update(sessionId).digest();
  const supplied = Buffer.from(signature, 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  return sessionId;
}

function sessionSecret(): string {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value || Buffer.byteLength(value, 'utf8') < 32) {
    throw new Error('ADMIN_SESSION_SECRET must contain at least 32 bytes');
  }
  return value;
}

function invalidCredentials(): DomainError {
  return new DomainError(
    'INVALID_CREDENTIALS',
    401,
    'Email, password, or authenticator code is invalid',
  );
}

function unauthenticated(): DomainError {
  return new DomainError('UNAUTHENTICATED', 401, 'Administrator authentication is required');
}
