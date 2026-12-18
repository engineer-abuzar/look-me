import type { PrismaClient } from '@creator/db';
import type { Clock } from '@creator/domain';
import pino from 'pino';

export interface ClaimedJob {
  id: string;
  type: string;
  runAt: Date;
  payload: unknown;
  attempts: number;
  dedupeKey: string;
}

export class WorkerRuntime {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly logger = pino({ level: process.env.LOG_LEVEL ?? 'info' }),
  ) {}

  async relayOutboxBatch(batchSize = 100): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const events = await tx.$queryRaw<
        Array<{
          id: bigint;
          type: string;
          aggregateType: string;
          aggregateId: string;
          payload: unknown;
        }>
      >`
        SELECT id, type, "aggregateType", "aggregateId", payload
        FROM "OutboxEvent"
        WHERE "publishedAt" IS NULL
        ORDER BY id
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      `;

      for (const event of events) {
        await tx.outboxEvent.update({
          where: { id: event.id },
          data: { publishedAt: this.clock.now(), attempts: { increment: 1 } },
        });
        this.logger.info(
          {
            event: 'outbox.dispatched',
            outboxId: event.id.toString(),
            aggregateId: event.aggregateId,
          },
          'outbox event dispatched',
        );
      }
      return events.length;
    });
  }

  async claimDueJobs(batchSize = 100, workerId = 'worker'): Promise<ClaimedJob[]> {
    return this.prisma.$queryRaw<ClaimedJob[]>`
      UPDATE "ScheduledJob"
      SET status = 'RUNNING', "lockedBy" = ${workerId}, "lockedAt" = ${this.clock.now()}
      WHERE id IN (
        SELECT id FROM "ScheduledJob"
        WHERE status = 'PENDING' AND "runAt" <= ${this.clock.now()}
        ORDER BY "runAt"
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, type, "runAt", payload, attempts, "dedupeKey"
    `;
  }

  async recoverStuckJobs(stuckForMinutes = 5): Promise<number> {
    const cutoff = new Date(this.clock.now().getTime() - stuckForMinutes * 60_000);
    const result = await this.prisma.scheduledJob.updateMany({
      where: {
        status: 'RUNNING',
        lockedAt: { lt: cutoff },
      },
      data: {
        status: 'PENDING',
        lockedBy: null,
        lockedAt: null,
      },
    });
    return result.count;
  }

  async failClaimedJob(jobId: string, errorMessage: string): Promise<void> {
    const job = await this.prisma.scheduledJob.findUnique({ where: { id: jobId } });
    if (!job) {
      return;
    }
    if (job.attempts >= 8) {
      await this.prisma.scheduledJob.update({
        where: { id: jobId },
        data: { status: 'DEAD', lastError: errorMessage },
      });
      this.logger.error(
        { event: 'job.dead', jobId, jobType: job.type },
        'scheduled job moved to DEAD',
      );
      return;
    }

    const nextDelaySeconds = Math.min(3600, 30 * 2 ** job.attempts);
    await this.prisma.scheduledJob.update({
      where: { id: jobId },
      data: {
        status: 'PENDING',
        attempts: { increment: 1 },
        runAt: new Date(this.clock.now().getTime() + nextDelaySeconds * 1000),
        lockedBy: null,
        lockedAt: null,
        lastError: errorMessage,
      },
    });
  }

  async completeJob(jobId: string): Promise<void> {
    await this.prisma.scheduledJob.update({
      where: { id: jobId },
      data: { status: 'DONE', lockedBy: null, lockedAt: null, lastError: null },
    });
  }
}
