import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { writeFile } from 'node:fs/promises';
import { ADMIN_SESSION_COOKIE } from './modules/admin-auth/admin-auth.constants.js';
process.env.DATABASE_URL ??= 'postgresql://creator:creator@localhost:5432/creator_membership';
process.env.REDIS_URL ??= 'redis://localhost:6379';

async function generate(): Promise<void> {
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('v1', {
    exclude: [{ path: '', method: RequestMethod.GET }],
  });
  const config = new DocumentBuilder()
    .setTitle('Creator Membership Platform API')
    .setDescription(
      'Creator Membership Platform API, including user and administrator authentication and creator onboarding endpoints',
    )
    .setVersion('0.1.0')
    .addCookieAuth(
      ADMIN_SESSION_COOKIE,
      { type: 'apiKey', in: 'cookie', name: ADMIN_SESSION_COOKIE },
      ADMIN_SESSION_COOKIE,
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  const output = process.env.OPENAPI_OUTPUT ?? '../../docs/openapi.json';
  await writeFile(output, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  await app.close();
  process.exit(0);
}

generate().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
