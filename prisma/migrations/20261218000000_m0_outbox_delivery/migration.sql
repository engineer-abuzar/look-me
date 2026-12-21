ALTER TABLE "OutboxEvent"
  ADD COLUMN "lockedBy" TEXT,
  ADD COLUMN "lockedAt" TIMESTAMPTZ(3),
  ADD COLUMN "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "lastError" TEXT,
  ADD COLUMN "deadAt" TIMESTAMPTZ(3);

CREATE INDEX "OutboxEvent_publishedAt_deadAt_nextAttemptAt_id_idx"
  ON "OutboxEvent"("publishedAt", "deadAt", "nextAttemptAt", id);
