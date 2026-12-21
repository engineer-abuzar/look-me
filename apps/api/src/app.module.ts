import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { HealthController } from './health.controller.js';
import { Redis } from 'ioredis';
import { createPrismaClient, IdempotencyService, PrismaClient } from '@creator/db';
import { REDIS } from './redis.token.js';
import { PINO_REDACTION_PATHS } from './redaction.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';
import { HttpMetricsInterceptor } from './http-metrics.interceptor.js';
import { AccessTokenGuard, AuthController, AuthService } from './auth.js';
import { AuthRepository } from './auth.repository.js';
import { CLOCK } from './clock.token.js';
import { SystemClock } from '@creator/domain';

const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
const prisma = createPrismaClient();

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        genReqId: (request) =>
          typeof request.headers['x-request-id'] === 'string'
            ? request.headers['x-request-id']
            : randomUUID(),
        redact: {
          paths: [...PINO_REDACTION_PATHS],
          censor: '[redacted]',
        },
      },
    }),
  ],
  controllers: [HealthController, AuthController],
  providers: [
    { provide: REDIS, useValue: redis },
    { provide: PrismaClient, useValue: prisma },
    { provide: CLOCK, useClass: SystemClock },
    AuthService,
    AuthRepository,
    AccessTokenGuard,
    {
      provide: IdempotencyService,
      useFactory: (database: PrismaClient) => new IdempotencyService(database),
      inject: [PrismaClient],
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: IdempotencyInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpMetricsInterceptor,
    },
  ],
  exports: [PrismaClient, IdempotencyService],
})
export class AppModule {}
