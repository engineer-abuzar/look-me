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
