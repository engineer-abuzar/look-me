import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { HealthController } from './health.controller.js';
import { InfrastructureModule } from './infrastructure/infrastructure.module.js';
import { PINO_REDACTION_PATHS } from './common/logging/redaction.js';
import { IdempotencyInterceptor } from './common/idempotency/idempotency.interceptor.js';
import { HttpMetricsInterceptor } from './common/telemetry/http-metrics.interceptor.js';
import { AuthModule } from './modules/auth/index.js';
import { AdminAuthModule } from './modules/admin-auth/index.js';
import { CreatorModule } from './modules/creator/index.js';
import { ContentModule } from './modules/content/index.js';

@Module({
  imports: [
    InfrastructureModule,
    AuthModule,
    AdminAuthModule,
    CreatorModule,
    ContentModule,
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
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor },
  ],
  exports: [InfrastructureModule],
})
export class AppModule {}
