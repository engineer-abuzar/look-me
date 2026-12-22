import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { DomainErrorFilter } from './common/errors/domain-error.filter.js';
import { loadConfig } from './config.js';
import { createObservabilitySdk } from './common/telemetry/observability.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const observability = createObservabilitySdk();
  observability.start();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.useGlobalFilters(new DomainErrorFilter());
  app.setGlobalPrefix('v1', {
    exclude: [{ path: '', method: RequestMethod.GET }],
  });
  app.enableCors({
    // origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    origin: '*',
    credentials: true,
  });
  const expressApp = app.getHttpAdapter().getInstance() as unknown as {
    set(name: string, value: number): void;
  };
  expressApp.set('trust proxy', config.TRUST_PROXY_HOPS);
  await app.listen(process.env.PORT ? Number(process.env.PORT) : 3000, '0.0.0.0');
  console.log(`🚀 API server listening on port ${process.env.PORT ?? 3000}`);
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
