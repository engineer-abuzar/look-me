import { randomUUID } from 'node:crypto';
import { Body, Controller, HttpCode, Inject, Post, Req, RequestMethod } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@creator/db';
import { TestContext } from '@creator/db/testing';
import type { Prisma } from '@creator/db';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { DomainErrorFilter } from './common/errors/domain-error.filter.js';
import { IdempotentPost } from './common/idempotency/idempotency.decorator.js';

interface RequestPrincipal {
  id: string;
}

interface TestAuthenticatedRequest {
  user: RequestPrincipal;
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function responseField(response: { body: unknown }, field: string): string {
  if (typeof response.body !== 'object' || response.body === null || !(field in response.body)) {
    throw new Error(`HTTP response is missing ${field}`);
  }
  const value = (response.body as Record<string, unknown>)[field];
  if (typeof value !== 'string') throw new Error(`HTTP response field ${field} is not a string`);
  return value;
}

@Controller('idempotency-probe')
class IdempotencyProbeController {
  static failNext = false;

  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  @Post('notifications')
  @IdempotentPost()
  async createNotification(
    @Req() request: TestAuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ): Promise<{ notificationId: string; userId: string }> {
    if (body.wait === true) await pause(80);
    if (IdempotencyProbeController.failNext) {
      IdempotencyProbeController.failNext = false;
      throw new Error('transient test operation failure');
    }
    const notification = await this.prisma.notification.create({
      data: {
        userId: request.user.id,
        type: 'IDEMPOTENCY_INTEGRATION',
        payload: {
          marker: typeof body.marker === 'string' ? body.marker : '',
        } satisfies Prisma.InputJsonObject,
      },
    });
    return { notificationId: notification.id, userId: request.user.id };
  }

  @Post('alternate-notifications')
  @HttpCode(200)
  @IdempotentPost()
  async createAlternateNotification(
    @Req() request: TestAuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ): Promise<{ notificationId: string; userId: string }> {
    return this.createNotification(request, body);
  }

  @Post('unmarked')
  @HttpCode(201)
  async createUnmarkedNotification(
    @Req() request: TestAuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ): Promise<{ notificationId: string }> {
    const notification = await this.prisma.notification.create({
      data: {
        userId: request.user.id,
        type: 'UNMARKED_POST_INTEGRATION',
        payload: { marker: typeof body.marker === 'string' ? body.marker : '' },
      },
    });
    return { notificationId: notification.id };
  }
}

describe('HTTP idempotency and API foundations', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let userOneId: string;
  let userTwoId: string;
  let testContext: TestContext;
  const principals = new Map<string, string>();
  const tokenOne = `integration-${randomUUID()}`;
  const tokenTwo = `integration-${randomUUID()}`;

  const auth = (token = tokenOne): { authorization: string } => ({
    authorization: `Bearer ${token}`,
  });
  const endpoint = '/v1/idempotency-probe/notifications';
  const requestClient = (): ReturnType<typeof request> =>
    request(app.getHttpServer() as Parameters<typeof request>[0]);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [IdempotencyProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('v1', {
      exclude: [{ path: '', method: RequestMethod.GET }],
    });
    app.useGlobalFilters(new DomainErrorFilter());
    app.use(
      (request: { headers: { authorization?: string } }, _response: unknown, next: () => void) => {
        const token = request.headers.authorization?.replace(/^Bearer /, '');
        const userId = token === undefined ? undefined : principals.get(token);
        if (userId !== undefined) {
          (request as typeof request & { user?: RequestPrincipal }).user = { id: userId };
        }
        next();
      },
    );
    await app.init();

    prisma = app.get(PrismaClient);
    redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    testContext = new TestContext(prisma);
    const [userOne, userTwo] = await Promise.all([
      testContext.createUser('Idempotency One'),
      testContext.createUser('Idempotency Two'),
    ]);
    userOneId = userOne.id;
    userTwoId = userTwo.id;
    principals.set(tokenOne, userOneId);
    principals.set(tokenTwo, userTwoId);
  });

  beforeEach(async () => {
    IdempotencyProbeController.failNext = false;
    await prisma.idempotencyKey.deleteMany({
      where: {
        OR: [{ key: { startsWith: `${userOneId}:` } }, { key: { startsWith: `${userTwoId}:` } }],
      },
    });
    await prisma.notification.deleteMany({ where: { userId: { in: [userOneId, userTwoId] } } });
  });

  afterAll(async () => {
    if (prisma && userOneId && userTwoId) {
      await testContext.cleanup();
    }
    if (redis) await redis.quit();
    if (app) await app.close();
  });

  it('returns health and connects to the database and Redis foundations', async () => {
    const root = await requestClient().get('/');
    expect(root.status, JSON.stringify(root.body)).toBe(200);
    expect(root.body).toEqual({ status: 'ok', service: 'api' });

    const health = await requestClient().get('/v1/health');
    expect(health.status, JSON.stringify(health.body)).toBe(200);
    expect(health.body).toEqual({ status: 'ok', service: 'api' });
    await expect(prisma.$queryRaw`SELECT 1`).resolves.toBeDefined();
    await expect(redis.ping()).resolves.toBe('PONG');
  });

  it('executes a marked POST once and replays its original status and body', async () => {
    const first = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'replay-first')
      .send({ marker: 'first' })
      .expect(201);
    const replay = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'replay-first')
      .send({ marker: 'first' })
      .expect(201);

    expect(replay.body).toEqual(first.body);
    expect(
      await prisma.notification.count({
        where: { userId: userOneId, type: 'IDEMPOTENCY_INTEGRATION' },
      }),
    ).toBe(1);
    const row = await prisma.idempotencyKey.findFirstOrThrow({
      where: { key: `${userOneId}:replay-first` },
    });
    expect(row.status).toBe('COMPLETE');
    expect(row.responseStatus).toBe(201);
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
  });

  it('rejects a changed request with 422 and the stable conflict code', async () => {
    await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'changed-body')
      .send({ marker: 'one' })
      .expect(201);
    const conflict = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'changed-body')
      .send({ marker: 'two' })
      .expect(422);

    expect(conflict.body).toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    expect(await prisma.notification.count({ where: { type: 'IDEMPOTENCY_INTEGRATION' } })).toBe(1);
  });

  it('keeps the same client key independent for different authenticated users', async () => {
    const first = await requestClient()
      .post(endpoint)
      .set(auth(tokenOne))
      .set('Idempotency-Key', 'same-user-key')
      .send({ marker: 'same' })
      .expect(201);
    const second = await requestClient()
      .post(endpoint)
      .set(auth(tokenTwo))
      .set('Idempotency-Key', 'same-user-key')
      .send({ marker: 'same' })
      .expect(201);

    expect(responseField(first, 'userId')).toBe(userOneId);
    expect(responseField(second, 'userId')).toBe(userTwoId);
    expect(responseField(second, 'notificationId')).not.toBe(
      responseField(first, 'notificationId'),
    );
    expect(
      await prisma.idempotencyKey.count({
        where: { key: { in: [`${userOneId}:same-user-key`, `${userTwoId}:same-user-key`] } },
      }),
    ).toBe(2);
  });

  it('keeps the same user key independent across endpoint scopes and preserves each status', async () => {
    const first = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'same-route-key')
      .send({ marker: 'route' })
      .expect(201);
    const second = await requestClient()
      .post('/v1/idempotency-probe/alternate-notifications')
      .set(auth())
      .set('Idempotency-Key', 'same-route-key')
      .send({ marker: 'route' })
      .expect(200);
    const replay = await requestClient()
      .post('/v1/idempotency-probe/alternate-notifications')
      .set(auth())
      .set('Idempotency-Key', 'same-route-key')
      .send({ marker: 'route' })
      .expect(200);

    expect(responseField(first, 'notificationId')).not.toBe(
      responseField(second, 'notificationId'),
    );
    expect(replay.body).toEqual(second.body);
  });

  it('serializes concurrent identical requests and executes the database operation once', async () => {
    const send = (): Promise<request.Response> =>
      requestClient()
        .post(endpoint)
        .set(auth())
        .set('Idempotency-Key', 'concurrent-key')
        .send({ marker: 'concurrent', wait: true });
    const [first, second] = await Promise.all([send(), send()]);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual(first.body);
    expect(
      await prisma.notification.count({
        where: { userId: userOneId, type: 'IDEMPOTENCY_INTEGRATION' },
      }),
    ).toBe(1);
  });

  it('allows a key to be reused after its 24-hour record expires', async () => {
    const first = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'expired-key')
      .send({ marker: 'before' })
      .expect(201);
    const row = await prisma.idempotencyKey.findFirstOrThrow({
      where: { key: `${userOneId}:expired-key` },
    });
    await prisma.idempotencyKey.update({
      where: { id: row.id },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    const second = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'expired-key')
      .send({ marker: 'after' })
      .expect(201);

    expect(responseField(second, 'notificationId')).not.toBe(
      responseField(first, 'notificationId'),
    );
    expect(await prisma.idempotencyKey.count({ where: { key: `${userOneId}:expired-key` } })).toBe(
      1,
    );
  });

  it('releases a failed operation reservation so an identical retry can succeed', async () => {
    IdempotencyProbeController.failNext = true;
    await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'failed-once')
      .send({ marker: 'retry' })
      .expect(500);
    expect(await prisma.idempotencyKey.count({ where: { key: `${userOneId}:failed-once` } })).toBe(
      0,
    );
    const retry = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'failed-once')
      .send({ marker: 'retry' })
      .expect(201);

    expect(responseField(retry, 'notificationId')).toBeTypeOf('string');
    expect(
      await prisma.notification.count({
        where: { userId: userOneId, type: 'IDEMPOTENCY_INTEGRATION' },
      }),
    ).toBe(1);
  });

  it('rejects missing and malformed keys on a marked operation', async () => {
    await requestClient().post(endpoint).set(auth()).send({ marker: 'missing' }).expect(400);
    const malformed = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'contains spaces')
      .send({ marker: 'malformed' })
      .expect(400);

    expect(malformed.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await prisma.notification.count({ where: { type: 'IDEMPOTENCY_INTEGRATION' } })).toBe(0);
  });

  it('requires authenticated request context without trusting a client user id', async () => {
    await requestClient()
      .post(endpoint)
      .set('Idempotency-Key', 'unauthenticated')
      .send({ marker: 'anonymous' })
      .expect(401);
    await requestClient()
      .post(endpoint)
      .set('Idempotency-Key', 'client-user-id')
      .set('x-user-id', userOneId)
      .send({ marker: 'anonymous' })
      .expect(401);
  });

  it('does not change behavior for an unmarked POST route', async () => {
    const first = await requestClient()
      .post('/v1/idempotency-probe/unmarked')
      .set(auth())
      .send({ marker: 'ordinary' })
      .expect(201);
    const second = await requestClient()
      .post('/v1/idempotency-probe/unmarked')
      .set(auth())
      .send({ marker: 'ordinary' })
      .expect(201);

    expect(responseField(first, 'notificationId')).not.toBe(
      responseField(second, 'notificationId'),
    );
    expect(
      await prisma.notification.count({
        where: { userId: userOneId, type: 'UNMARKED_POST_INTEGRATION' },
      }),
    ).toBe(2);
    expect(await prisma.idempotencyKey.count()).toBe(0);
  });

  it('leaves no unusable reservation when the database rejects reservation access', async () => {
    await prisma.$executeRaw`ALTER TABLE "IdempotencyKey" RENAME TO "IdempotencyKey_unavailable"`;
    try {
      await requestClient()
        .post(endpoint)
        .set(auth())
        .set('Idempotency-Key', 'database-failure')
        .send({ marker: 'db' })
        .expect(500);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "IdempotencyKey_unavailable" RENAME TO "IdempotencyKey"`;
    }
    const retry = await requestClient()
      .post(endpoint)
      .set(auth())
      .set('Idempotency-Key', 'database-failure')
      .send({ marker: 'db' })
      .expect(201);

    expect(responseField(retry, 'notificationId')).toBeTypeOf('string');
    expect(
      await prisma.idempotencyKey.count({ where: { key: `${userOneId}:database-failure` } }),
    ).toBe(1);
  });
});
