import { createPrismaClient } from '@creator/db';
import { SystemClock } from '@creator/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { intakeWebhook } from './webhooks.js';

const prisma = createPrismaClient();

describe('webhook intake', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.scheduledJob.deleteMany();
    await prisma.webhookEvent.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('stores and schedules one webhook process for replayed delivery', async () => {
    const webhook = {
      provider: 'fake',
      eventId: 'event-replay',
      type: 'payment.succeeded',
      payload: {},
    };

    const first = await intakeWebhook(prisma, new SystemClock(), webhook);
    const replay = await intakeWebhook(prisma, new SystemClock(), webhook);

    expect(first.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect(
      await prisma.webhookEvent.count({ where: { provider: 'fake', eventId: 'event-replay' } }),
    ).toBe(1);
    expect(
      await prisma.scheduledJob.count({ where: { dedupeKey: 'webhook:fake:event-replay' } }),
    ).toBe(1);
  });
});
