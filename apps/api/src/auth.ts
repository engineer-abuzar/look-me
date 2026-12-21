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
import { Prisma } from '@creator/db';
import { AuthResponse, LoginRequest, RefreshRequest, RegisterRequest } from '@creator/api-types';
import type { AuthUser } from '@creator/api-types';
import { DomainError } from '@creator/domain';
import type { Clock } from '@creator/domain';
import argon2 from 'argon2';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Redis } from 'ioredis';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { REDIS } from './redis.token.js';
import { AuthRepository } from './auth.repository.js';
import { CLOCK } from './clock.token.js';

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
    @Inject(AuthRepository) private readonly repository: AuthRepository,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async register(input: unknown, ip: string): Promise<AuthResponse> {
    const parsed = RegisterRequest.safeParse(input);
    if (!parsed.success)
      throw new DomainError('VALIDATION_FAILED', 400, 'Registration details are invalid');
    await this.limit(ip, parsed.data.email);
    const passwordHash = await argon2.hash(parsed.data.password, { type: argon2.argon2id });
    const now = this.clock.now();
    let user;
    try {
      user = await this.repository.createAccount({
        email: parsed.data.email,
        displayName: parsed.data.displayName,
        adultConfirmedAt: now,
        passwordHash,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainError(
          'ACCOUNT_EXISTS',
          409,
          'An account with these details already exists',
        );
      }
      throw error;
    }
    if (user.status !== 'ACTIVE')
      throw new DomainError('ACCOUNT_RESTRICTED', 403, 'This account cannot sign in');
    return this.issueSession(user);
  }

  async login(input: unknown, ip: string): Promise<AuthResponse> {
    const parsed = LoginRequest.safeParse(input);
    if (!parsed.success)
      throw new DomainError('VALIDATION_FAILED', 400, 'Email or password is invalid');
    await this.limit(ip, parsed.data.email);
    const identity = await this.repository.findLocalIdentity(parsed.data.email);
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
    if (!parsed.success)
      throw new DomainError('UNAUTHENTICATED', 401, 'Refresh session is invalid');
    await this.limit(ip);
    const tokenHash = hashToken(parsed.data.refreshToken);
    const now = this.clock.now();
    const existing = await this.repository.findSessionToken(tokenHash);
    if (!existing) throw new DomainError('UNAUTHENTICATED', 401, 'Refresh session is invalid');
    await this.limitAccount(existing.user.email);
    if (existing.revokedAt !== null) {
      await this.repository.revokeSession(existing.sessionId, now);
      throw new DomainError(
        'UNAUTHENTICATED',
        401,
        'Refresh token reuse detected; session revoked',
      );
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
    const rotated = await this.repository.rotateRefreshToken({
      currentId: existing.id,
      sessionId: existing.sessionId,
      userId: existing.userId,
      tokenHash: nextHash,
      expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000),
      now,
    });
    if (!rotated)
      throw new DomainError(
        'UNAUTHENTICATED',
        401,
        'Refresh token reuse detected; session revoked',
      );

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

  async logout(input: unknown): Promise<{ loggedOut: true }> {
    const parsed = RefreshRequest.safeParse(input);
    if (parsed.success) {
      const token = await this.repository.findSessionToken(hashToken(parsed.data.refreshToken));
      if (token) await this.repository.revokeSession(token.sessionId, this.clock.now());
    }
    return { loggedOut: true };
  }

  async currentUser(userId: string): Promise<AuthUser> {
    const user = await this.repository.findUser(userId);
    if (!user || user.status !== 'ACTIVE') {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }
    return toAuthUser(user);
  }

  async authenticate(token: string): Promise<AuthPrincipal> {
    const claims = this.verifyAccessToken(token);
    const user = await this.repository.findUser(claims.sub);
    if (!user || user.status !== 'ACTIVE') {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }
    if (!(await this.repository.hasActiveSession(user.id, claims.sid, this.clock.now()))) {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }
    return { id: user.id, sessionId: claims.sid };
  }

  private async issueSession(user: {
    id: string;
    email: string;
    displayName: string;
  }): Promise<AuthResponse> {
    const now = this.clock.now();
    const sessionId = `ses_${randomBytes(24).toString('base64url')}`;
    const refreshToken = randomBytes(48).toString('base64url');
    await this.repository.createRefreshToken({
      sessionId,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000),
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

  private async limitAccount(accountId: string): Promise<void> {
    const count = await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
      1,
      `auth-rate:account:${accountId}`,
    );
    if (Number(count) > MAX_REQUESTS_PER_MINUTE) {
      throw new DomainError('RATE_LIMITED', 429, 'Too many authentication attempts');
    }
  }

  private async revokeSession(sessionId: string, now: Date): Promise<void> {
    await this.repository.revokeSession(sessionId, now);
  }

  private signAccessToken(userId: string, sessionId: string): string {
    const issuedAt = Math.floor(this.clock.now().getTime() / 1000);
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
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
        throw new Error('bad signature');
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        alg?: unknown;
      };
      const claims = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8'),
      ) as Partial<AccessClaims>;
      if (
        header.alg !== 'HS256' ||
        typeof claims.sub !== 'string' ||
        typeof claims.sid !== 'string' ||
        typeof claims.iat !== 'number' ||
        typeof claims.exp !== 'number' ||
        claims.exp <= Math.floor(this.clock.now().getTime() / 1000)
      )
        throw new Error('invalid claims');
      return claims as AccessClaims;
    } catch {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }
  }
}

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    request.user = await this.auth.authenticate(token);
    return true;
  }
}

@Controller()
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('auth/register')
  @ApiOperation({ summary: 'Register a local user account with 18+ confirmation' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'displayName', 'password', 'adultConfirmed'],
      properties: {
        email: { type: 'string', format: 'email' },
        displayName: { type: 'string', maxLength: 80 },
        password: { type: 'string', minLength: 12, maxLength: 128, format: 'password' },
        adultConfirmed: { type: 'boolean', enum: [true] },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Account created and user session issued' })
  async register(@Body() body: unknown, @Req() request: AuthRequest): Promise<AuthResponse> {
    return this.auth.register(body, request.ip || 'unknown');
  }

  @Post('auth/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticate a local user account' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email' },
        password: { type: 'string', format: 'password' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'User session issued' })
  async login(@Body() body: unknown, @Req() request: AuthRequest): Promise<AuthResponse> {
    return this.auth.login(body, request.ip || 'unknown');
  }

  @Post('auth/refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate a refresh token and issue a new access token' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['refreshToken'],
      properties: { refreshToken: { type: 'string', minLength: 32 } },
    },
  })
  @ApiResponse({ status: 200, description: 'Refresh token rotated' })
  async refresh(@Body() body: unknown, @Req() request: AuthRequest): Promise<AuthResponse> {
    return this.auth.refresh(body, request.ip || 'unknown');
  }

  @Post('auth/logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke the refresh-token session' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['refreshToken'],
      properties: { refreshToken: { type: 'string', minLength: 32 } },
    },
  })
  @ApiResponse({ status: 200, description: 'Session revoked' })
  async logout(@Body() body: unknown): Promise<{ loggedOut: true }> {
    return this.auth.logout(body);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return the authenticated user' })
  @ApiResponse({ status: 200, description: 'Current user' })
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
