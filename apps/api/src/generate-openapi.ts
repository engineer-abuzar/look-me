import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { writeFile } from 'node:fs/promises';
process.env.DATABASE_URL ??= 'postgresql://creator:creator@localhost:5432/creator_membership';
process.env.REDIS_URL ??= 'redis://localhost:6379';

async function generate(): Promise<void> {
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('v1');
  const config = new DocumentBuilder()
    .setTitle('Creator Membership Platform API')
    .setDescription(
      'Creator Membership Platform API, including M1 authentication and creator onboarding endpoints',
    )
    .setVersion('0.1.0')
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
