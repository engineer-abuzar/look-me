import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@creator/db';
import type { Clock } from '@creator/domain';
import pino from 'pino';
import { metrics } from '@opentelemetry/api';

export interface OutboxMessage {
  id: bigint;
  type: string;
  aggregateType: string;
  aggregateId: string;
  payload: unknown;
  attempts: number;
}

export interface ClaimedJob {
  id: string;
  type: string;
  runAt: Date;
  payload: unknown;
  attempts: number;
  dedupeKey: string;
}

/** Handlers must be idempotent by event.id because a crash after the side effect can cause redelivery. */
export type OutboxHandler = (event: OutboxMessage) => Promise<void>;
/** Job handlers must reload authoritative state and safely tolerate retry after a crash. */
export type ScheduledJobHandler = (job: ClaimedJob) => Promise<void>;

export interface WorkerHandlers {
  outbox: ReadonlyMap<string, OutboxHandler>;
  jobs: ReadonlyMap<string, ScheduledJobHandler>;
}

export interface WorkerBatchResult {
  outboxProcessed: number;
  jobsProcessed: number;
}

const MAX_JOB_ATTEMPTS = 8;
const MAX_OUTBOX_ATTEMPTS = 10;
const LOCK_LEASE_MS = 5 * 60_000;
const EMPTY_HANDLERS: WorkerHandlers = { outbox: new Map(), jobs: new Map() };
let workerInstruments: ReturnType<typeof createWorkerInstruments> | undefined;

function createWorkerInstruments() {
  const meter = metrics.getMeter('creator-membership-worker');
  return {
    processedItems: meter.createCounter('worker.items.processed', {
      description: 'Successfully completed worker jobs and outbox events',
      unit: '{item}',
    }),
    retriedItems: meter.createCounter('worker.items.retried', {
      description: 'Worker jobs and outbox events scheduled for retry',
      unit: '{item}',
    }),
    deadItems: meter.createCounter('worker.items.dead', {
      description: 'Worker jobs and outbox events moved to dead letter state',
      unit: '{item}',
    }),
    queueBacklog: meter.createHistogram('worker.queue.backlog', {
      description: 'Pending items observed before a worker pass',
      unit: '{item}',
      advice: { explicitBucketBoundaries: [0, 1, 5, 10, 25, 50, 100, 500, 1000] },
    }),
  };
}

function getWorkerInstruments(): ReturnType<typeof createWorkerInstruments> {
  workerInstruments ??= createWorkerInstruments();
  return workerInstruments;
}

export function recordWorkerMetric(
  kind: 'processed' | 'retried' | 'dead' | 'backlog',
  queue: 'outbox' | 'scheduled_job',
  value = 1,
): void {
  const instruments = getWorkerInstruments();
  switch (kind) {
    case 'processed':
      instruments.processedItems.add(value, { queue });
      break;
    case 'retried':
      instruments.retriedItems.add(value, { queue });
      break;
    case 'dead':
      instruments.deadItems.add(value, { queue });
      break;
    case 'backlog':
      instruments.queueBacklog.record(value, { queue });
      break;
  }
}

function retryDelaySeconds(attempts: number): number {
  return Math.min(3600, 30 * 2 ** Math.max(0, attempts - 1));
}

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

export class WorkerRuntime {
  readonly workerId = `${process.pid}:${randomUUID()}`;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly logger = pino({ level: process.env.LOG_LEVEL ?? 'info' }),
    private readonly handlers: WorkerHandlers = EMPTY_HANDLERS,
  ) {}

  async runOnce(batchSize = 100): Promise<WorkerBatchResult> {
    const [outboxBacklog, jobBacklog] = await Promise.all([
      this.prisma.outboxEvent.count({ where: { publishedAt: null, deadAt: null } }),
      this.prisma.scheduledJob.count({ where: { status: 'PENDING' } }),
    ]);
    recordWorkerMetric('backlog', 'outbox', outboxBacklog);
    recordWorkerMetric('backlog', 'scheduled_job', jobBacklog);
    await this.recoverStuckJobs();
    const outboxProcessed = await this.processOutboxBatch(batchSize);
    const jobsProcessed = await this.processDueJobs(batchSize);
    return { outboxProcessed, jobsProcessed };
  }

  async processOutboxBatch(batchSize = 100): Promise<number> {
    const events = await this.claimOutboxEvents(batchSize);
    for (const event of events) {
      const handler = this.handlers.outbox.get(event.type);
      if (!handler) {
        await this.failOutboxEvent(event, `UnsupportedOutboxType:${event.type}`, false);
        continue;
      }

      try {
        await handler(event);
        const result = await this.prisma.outboxEvent.updateMany({
          where: {
            id: event.id,
            lockedBy: this.workerId,
            attempts: event.attempts,
            publishedAt: null,
          },
          data: {
            publishedAt: this.clock.now(),
            lockedBy: null,
            lockedAt: null,
            lastError: null,
          },
        });
        if (result.count === 1) {
          recordWorkerMetric('processed', 'outbox');
          this.logger.info(
            {
              event: 'outbox.dispatched',
              outboxId: event.id.toString(),
            },
            'outbox handler completed',
          );
        }
      } catch (error) {
        await this.failOutboxEvent(event, errorType(error), true);
      }
    }
    return events.length;
  }

  async claimOutboxEvents(batchSize = 100): Promise<OutboxMessage[]> {
    const now = this.clock.now();
    const expiredBefore = new Date(now.getTime() - LOCK_LEASE_MS);
    return this.prisma.$transaction(
      (tx) =>
        tx.$queryRaw<OutboxMessage[]>`
        WITH due AS (
          SELECT id
          FROM "OutboxEvent"
          WHERE "publishedAt" IS NULL
            AND "deadAt" IS NULL
            AND "nextAttemptAt" <= ${now}
            AND ("lockedAt" IS NULL OR "lockedAt" < ${expiredBefore})
          ORDER BY id
          LIMIT ${batchSize}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE "OutboxEvent" AS event
        SET "lockedBy" = ${this.workerId},
            "lockedAt" = ${now},
            attempts = event.attempts + 1
        FROM due
        WHERE event.id = due.id
        RETURNING event.id, event.type, event."aggregateType", event."aggregateId",
                  event.payload, event.attempts
      `,
    );
  }

  async processDueJobs(batchSize = 100): Promise<number> {
    const jobs = await this.claimDueJobs(batchSize, this.workerId);
    for (const job of jobs) {
      const handler = this.handlers.jobs.get(job.type);
      if (!handler) {
        await this.markJobDead(job, `UnsupportedJobType:${job.type}`);
        continue;
      }

      try {
        await handler(job);
        await this.completeJob(job.id, this.workerId);
      } catch (error) {
        await this.failClaimedJob(job, errorType(error), this.workerId);
      }
    }
    return jobs.length;
  }

  async claimDueJobs(batchSize = 100, workerId = this.workerId): Promise<ClaimedJob[]> {
    const now = this.clock.now();
    return this.prisma.$queryRaw<ClaimedJob[]>`
      UPDATE "ScheduledJob"
      SET status = 'RUNNING', "lockedBy" = ${workerId}, "lockedAt" = ${now}, attempts = attempts + 1
      WHERE id IN (
        SELECT id FROM "ScheduledJob"
        WHERE status = 'PENDING' AND "runAt" <= ${now}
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
      where: { status: 'RUNNING', lockedAt: { lt: cutoff } },
      data: { status: 'PENDING', lockedBy: null, lockedAt: null },
    });
    if (result.count > 0) {
      this.logger.warn(
        { event: 'jobs.recovered', count: result.count },
        'recovered expired job leases',
      );
    }
    return result.count;
  }

  async failClaimedJob(
    job: ClaimedJob,
    failureType: string,
    workerId = this.workerId,
  ): Promise<void> {
    const now = this.clock.now();
    const terminal = job.attempts >= MAX_JOB_ATTEMPTS;
    const result = await this.prisma.scheduledJob.updateMany({
      where: { id: job.id, status: 'RUNNING', lockedBy: workerId, attempts: job.attempts },
      data: terminal
        ? { status: 'DEAD', lastError: failureType, lockedBy: null, lockedAt: null }
        : {
            status: 'PENDING',
            runAt: new Date(now.getTime() + retryDelaySeconds(job.attempts) * 1000),
            lastError: failureType,
            lockedBy: null,
            lockedAt: null,
          },
    });
    if (result.count === 1) {
      recordWorkerMetric(terminal ? 'dead' : 'retried', 'scheduled_job');
    }
    this.logger[terminal ? 'error' : 'warn'](
      {
        event: terminal ? 'job.dead' : 'job.retry',
        jobId: job.id,
        jobType: job.type,
        attempt: job.attempts,
      },
      terminal ? 'scheduled job reached its retry limit' : 'scheduled job scheduled for retry',
    );
  }

  async completeJob(jobId: string, workerId = this.workerId): Promise<boolean> {
    const result = await this.prisma.scheduledJob.updateMany({
      where: { id: jobId, status: 'RUNNING', lockedBy: workerId },
      data: { status: 'DONE', lockedBy: null, lockedAt: null, lastError: null },
    });
    if (result.count === 1) recordWorkerMetric('processed', 'scheduled_job');
    return result.count === 1;
  }

  private async markJobDead(job: ClaimedJob, failureType: string): Promise<void> {
    const result = await this.prisma.scheduledJob.updateMany({
      where: { id: job.id, status: 'RUNNING', lockedBy: this.workerId, attempts: job.attempts },
      data: { status: 'DEAD', lastError: failureType, lockedBy: null, lockedAt: null },
    });
    if (result.count === 1) recordWorkerMetric('dead', 'scheduled_job');
    this.logger.error(
      { event: 'job.unsupported', jobId: job.id, jobType: job.type },
      'scheduled job has no registered handler',
    );
  }

  private async failOutboxEvent(
    event: OutboxMessage,
    failureType: string,
    retryable: boolean,
  ): Promise<void> {
    const now = this.clock.now();
    const terminal = !retryable || event.attempts >= MAX_OUTBOX_ATTEMPTS;
    const result = await this.prisma.outboxEvent.updateMany({
      where: {
        id: event.id,
        lockedBy: this.workerId,
        attempts: event.attempts,
        publishedAt: null,
      },
      data: terminal
        ? { deadAt: now, lastError: failureType, lockedBy: null, lockedAt: null }
        : {
            lastError: failureType,
            nextAttemptAt: new Date(now.getTime() + retryDelaySeconds(event.attempts) * 1000),
            lockedBy: null,
            lockedAt: null,
          },
    });
    if (result.count === 1) {
      recordWorkerMetric(terminal ? 'dead' : 'retried', 'outbox');
    }
    this.logger[terminal ? 'error' : 'warn'](
      {
        event: terminal ? 'outbox.dead' : 'outbox.retry',
        outboxId: event.id.toString(),
        attempt: event.attempts,
      },
      terminal ? 'outbox event reached its retry limit' : 'outbox event scheduled for retry',
    );
  }
}
