import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '@creator/domain';
import { Redis } from 'ioredis';
import { REDIS } from '../../infrastructure/redis.token.js';
import { RATE_LIMIT_RULE } from './rate-limit.decorator.js';
import type { RateLimitRule } from './rate-limit.decorator.js';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<RateLimitRule>(RATE_LIMIT_RULE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule || rule.limit < 1 || rule.windowSeconds < 1 || !rule.scope) {
      throw new DomainError('INVALID_STATE', 500, 'A valid route rate limit is required');
    }

    const request = context.switchToHttp().getRequest<{ user?: { id?: string } }>();
    const userId = request.user?.id;
    if (!userId) {
      throw new DomainError('UNAUTHENTICATED', 401, 'Authentication is required');
    }

    const count = await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      1,
      `rate-limit:${rule.scope}:${userId}`,
      rule.windowSeconds,
    );
    if (Number(count) > rule.limit) {
      throw new DomainError('RATE_LIMITED', 429, 'Too many requests');
    }
    return true;
  }
}
