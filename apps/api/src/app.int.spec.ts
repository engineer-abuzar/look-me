import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { createPrismaClient } from '@creator/db';
import { Redis } from 'ioredis';

describe('GET /v1/health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1');
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('returns API health', async () => {
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/v1/health')
      .expect(200, {
        status: 'ok',
        service: 'api',
      });
  });

  it('connects to PostgreSQL and Redis foundations', async () => {
    const prisma = createPrismaClient();
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    try {
      await expect(prisma.$queryRaw`SELECT 1`).resolves.toBeDefined();
      await expect(redis.ping()).resolves.toBe('PONG');
    } finally {
      await prisma.$disconnect();
      await redis.quit();
    }
  });
});
