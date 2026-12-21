import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Prisma, PrismaClient } from '@creator/db';
import { AuthResponse, LoginRequest, RefreshRequest, RegisterRequest } from '@creator/api-types';
import type { AuthUser } from '@creator/api-types';
import { DomainError } from '@creator/domain';
import argon2 from 'argon2';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Redis } from 'ioredis';
import { REDIS } from './redis.token.js';

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_REQUESTS_PER_MINUTE = 10;
const DUMMY_PASSWORD_HASH = argon2.hash(randomBytes(32).toString('hex'));

interface AccessClaims {
  sub: string;
  sid: string;
  iat: number;
  exp: number;
}

export interface AuthPrincipal {
  id: string;
  sessionId: string;
}

type AuthRequest = {
  ip?: string;
  headers: { authorization?: string };
  user?: AuthPrincipal;
};

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async register(input: unknown, ip: string): Promise<AuthResponse> {
    const parsed = RegisterRequest.safeParse(input);
    if (!parsed.success) throw new DomainError('VALIDATION_FAILED', 400, 'Registration details are invalid');
    await this.limit(ip, parsed.data.email);
    const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });
    const now = new Date();
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          email: parsed.data.email,
          displayName: parsed.data.displayName,
          adultConfirmedAt: now,
          identities: {
            create: { provider: 'local', subject: parsed.data.email, passwordHash },
          },
        },
        select: { id: true, email: true, displayName: true, status: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainError('ACCOUNT_EXISTS', 409, 'An account with these details already exists');
      }
      throw error;
    }
    if (user.status !== 'ACTIVE') throw new DomainError('ACCOUNT_RESTRICTED', 403, 'This account cannot sign in');
    return this.issueSession(user);
  }

  async login(input: unknown, ip: string): Promise<AuthResponse> {
    const parsed = LoginRequest.safeParse(input);
    if (!parsed.success) throw new DomainError('VALIDATION_FAILED', 400, 'Email or password is invalid');
    await this.limit(ip, parsed.data.email);
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'local', subject: parsed.data.email } },
      include: { user: true },
    });
    const passwordHash = identity?.passwordHash;
    const storedHash = passwordHash ?? (await DUMMY_PASSWORD_HASH);
    const matches = await argon2.verify(storedHash, parsed.data.password).catch(() => false);
    if (!identity || !passwordHash || !matches) {
      throw new DomainError('INVALID_CREDENTIALS', 401, 'Email or password is invalid');
    }
    if (identity.user.status !== 'ACTIVE') {
      throw new DomainError('ACCOUNT_RESTRICTED', 403, 'This account cannot sign in');
    }
    return this.issueSession(identity.user);
  }

  async refresh(input: unknown, ip: string): Promise<AuthResponse> {
    const parsed = RefreshRequest.safeParse(input);
    if (!parsed.success) throw new DomainError('UNAUTHENTICATED', 401, 'Refresh session is invalid');
    await this.limit(ip);
    const tokenHash = hashToken(parsed.data.refreshToken);
    const now = new Date();
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!existing) throw new DomainError('UNAUTHENTICATED', 401, 'Refresh session is invalid');
    if (existing.revokedAt !== null) {
      await this.prisma.refreshToken.updateMany({
        where: { sessionId: existing.sessionId, revokedAt: null },
        data: { revokedAt: now },
      });
      throw new DomainError('UNAUTHENTICATED', 401, 'Refresh token reuse detected; session revoked');
    }
    if (existing.expiresAt <= now) {
      throw new DomainError('UNAUTHENTICATED', 401, 'Refresh session is expired');
    }
    if (existing.user.status !== 'ACTIVE') {
      await this.revokeSession(existing.sessionId, now);
      throw new DomainError('ACCOUNT_RESTRICTED', 403, 'This account cannot sign in');
    }

    const nextRefreshToken = randomBytes(48).toString('base64url');
    const nextHash = hashToken(nextRefreshToken);
    const rotated = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (consumed.count !== 1) {
        await tx.refreshToken.updateMany({
          where: { sessionId: existing.sessionId, revokedAt: null },
          data: { revokedAt: now },
        });
        return false;
      }
      const replacement = await tx.refreshToken.create({
        data: {
          sessionId: existing.sessionId,
          userId: existing.userId,
          tokenHash: nextHash,
          expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000),
        },
      });
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: replacement.id },
      });
      return true;
    });
    if (!rotated) throw new DomainError('UNAUTHENTICATED', 401, 'Refresh token reuse detected; session revoked');

    const accessToken = this.signAccessToken(existing.userId, existing.sessionId);
    const response = {
      accessToken,
      refreshToken: nextRefreshToken,
      accessTokenExpiresIn: ACCESS_TTL_SECONDS as 900,
      refreshTokenExpiresIn: REFRESH_TTL_SECONDS as 2_592_000,
      user: toAuthUser(existing.user),
    } satisfies AuthResponse;
    return AuthResponse.parse(response);
  }

  async logout(principal: AuthPrincipal): Promise<{ loggedOut: true }> {
    await this.revokeSession(principal.sessionId, new Date());
    return { loggedOut: true };
  }

  async currentUser(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }
    return toAuthUser(user);
  }

  async authenticate(token: string): Promise<AuthPrincipal> {
    const claims = this.verifyAccessToken(token);
    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: { id: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }
    const activeSession = await this.prisma.refreshToken.findFirst({
      where: { sessionId: claims.sid, userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!activeSession) throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    return { id: user.id, sessionId: claims.sid };
  }

  private async issueSession(user: {
    id: string;
    email: string;
    displayName: string;
  }): Promise<AuthResponse> {
    const now = new Date();
    const sessionId = `ses_${randomBytes(24).toString('base64url')}`;
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        sessionId,
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000),
      },
    });
    return AuthResponse.parse({
      accessToken: this.signAccessToken(user.id, sessionId),
      refreshToken,
      accessTokenExpiresIn: ACCESS_TTL_SECONDS as 900,
      refreshTokenExpiresIn: REFRESH_TTL_SECONDS as 2_592_000,
      user: toAuthUser(user),
    });
  }

  private async limit(ip: string, account?: string): Promise<void> {
    for (const key of [`ip:${ip}`, ...(account === undefined ? [] : [`account:${account}`])]) {
      const redisKey = `auth-rate:${key}`;
      const count = await this.redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        redisKey,
      );
      if (Number(count) > MAX_REQUESTS_PER_MINUTE) {
        throw new DomainError('RATE_LIMITED', 429, 'Too many authentication attempts');
      }
    }
  }

  private async revokeSession(sessionId: string, now: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { sessionId, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  private signAccessToken(userId: string, sessionId: string): string {
    const issuedAt = Math.floor(Date.now() / 1000);
    const claims: AccessClaims = {
      sub: userId,
      sid: sessionId,
      iat: issuedAt,
      exp: issuedAt + ACCESS_TTL_SECONDS,
    };
    const content = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
    return `${content}.${createHmac('sha256', accessSecret()).update(content).digest('base64url')}`;
  }

  private verifyAccessToken(token: string): AccessClaims {
    try {
      const parts = token.split('.');
      if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) throw new Error('bad token');
      const content = `${parts[0]}.${parts[1]}`;
      const expected = createHmac('sha256', accessSecret()).update(content).digest();
      const supplied = Buffer.from(parts[2], 'base64url');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new Error('bad signature');
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as { alg?: unknown };
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Partial<AccessClaims>;
      if (
        header.alg !== 'HS256' ||
        typeof claims.sub !== 'string' ||
        typeof claims.sid !== 'string' ||
        typeof claims.iat !== 'number' ||
        typeof claims.exp !== 'number' ||
        claims.exp <= Math.floor(Date.now() / 1000)
      ) throw new Error('invalid claims');
      return claims as AccessClaims;
    } catch {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }
  }
}

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    request.user = await this.auth.authenticate(token);
    return true;
  }
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  async register(@Body() body: unknown, @Req() request: AuthRequest): Promise<AuthResponse> {
    return this.auth.register(body, request.ip || 'unknown');
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() request: AuthRequest): Promise<AuthResponse> {
    return this.auth.login(body, request.ip || 'unknown');
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown, @Req() request: AuthRequest): Promise<AuthResponse> {
    return this.auth.refresh(body, request.ip || 'unknown');
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(AccessTokenGuard)
  async logout(@Req() request: AuthRequest): Promise<{ loggedOut: true }> {
    return this.auth.logout(request.user!);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  async me(@Req() request: AuthRequest): Promise<AuthUser> {
    return this.auth.currentUser(request.user!.id);
  }
}

function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function accessSecret(): string {
  const secret = process.env.AUTH_ACCESS_TOKEN_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('AUTH_ACCESS_TOKEN_SECRET must contain at least 32 bytes');
  }
  return secret;
}

function toAuthUser(user: { id: string; email: string; displayName: string }): AuthUser {
  return { id: user.id, email: user.email, displayName: user.displayName };
}
