# Outbox lag

1. Measure `OutboxEvent.publishedAt` lag and relay worker health.
2. Restart only the worker process; PostgreSQL remains authoritative.
3. Confirm handlers are idempotent on outbox event id.
4. Investigate relay exceptions and retry/dead-event counts.
