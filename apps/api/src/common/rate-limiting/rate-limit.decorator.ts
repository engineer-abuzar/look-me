import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_RULE = 'rateLimitRule';

export interface RateLimitRule {
  scope: string;
  limit: number;
  windowSeconds: number;
}

export const RateLimit = (rule: RateLimitRule): MethodDecorator =>
  SetMetadata(RATE_LIMIT_RULE, rule);
