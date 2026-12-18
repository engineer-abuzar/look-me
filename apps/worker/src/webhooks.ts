import { Prisma, PrismaClient } from '@creator/db';
import type { Clock } from '@creator/domain';

export interface NormalizedWebhook {
  provider: string;
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface WebhookIntakeResult {
  received: boolean;
  webhookId: string;
  replayed: boolean;
}

export async function intakeWebhook(
  prisma: PrismaClient,
  clock: Clock,
  webhook: NormalizedWebhook,
): Promise<WebhookIntakeResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.webhookEvent.findUnique({
      where: {
        provider_eventId: {
          provider: webhook.provider,
          eventId: webhook.eventId,
        },
      },
    });
    if (existing) {
      return { received: true, webhookId: existing.id, replayed: true };
    }

    const created = await tx.webhookEvent.create({
      data: {
        provider: webhook.provider,
        eventId: webhook.eventId,
        type: webhook.type,
        payload: webhook.payload as Prisma.JsonObject,
        receivedAt: clock.now(),
      },
    });
    await tx.scheduledJob.create({
      data: {
        type: 'WEBHOOK_PROCESS',
        runAt: clock.now(),
        payload: { webhookId: created.id },
        dedupeKey: `webhook:${webhook.provider}:${webhook.eventId}`,
      },
    });
    return { received: true, webhookId: created.id, replayed: false };
  });
}
