import { metrics } from '@opentelemetry/api';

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
