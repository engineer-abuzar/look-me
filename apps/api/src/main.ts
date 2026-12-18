import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { DomainErrorFilter } from './domain-error.filter.js';
import { loadConfig } from './config.js';
import { createObservabilitySdk } from './observability.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const observability = createObservabilitySdk();
  observability.start();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.useGlobalFilters(new DomainErrorFilter());
  app.setGlobalPrefix('v1');
  await app.listen(process.env.PORT ? Number(process.env.PORT) : 3000);
  void config;
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
