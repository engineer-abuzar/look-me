import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { HealthController } from './health.controller.js';
import { Redis } from 'ioredis';
import { createPrismaClient, PrismaClient } from '@creator/db';
import { REDIS } from './redis.token.js';
import { PINO_REDACTION_PATHS } from './redaction.js';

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
  controllers: [HealthController],
  providers: [
    { provide: REDIS, useValue: redis },
    { provide: PrismaClient, useValue: prisma },
  ],
})
export class AppModule {}
