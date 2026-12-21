CREATE TYPE "IdempotencyStatus" AS ENUM ('PROCESSING', 'COMPLETE');

ALTER TABLE "IdempotencyKey"
  ADD COLUMN "status" "IdempotencyStatus" NOT NULL DEFAULT 'PROCESSING',
  ADD COLUMN "reservationToken" TEXT,
  ADD COLUMN "reservationExpiresAt" TIMESTAMPTZ(3),
  ADD COLUMN "responseHasBody" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "expiresAt" TIMESTAMPTZ(3);

UPDATE "IdempotencyKey"
SET "status" = CASE
      WHEN "responseStatus" IS NOT NULL AND "responseBody" IS NOT NULL THEN 'COMPLETE'::"IdempotencyStatus"
      ELSE 'PROCESSING'::"IdempotencyStatus"
    END,
    "responseHasBody" = ("responseBody" IS NOT NULL),
    "reservationExpiresAt" = CASE
      WHEN "responseStatus" IS NOT NULL AND "responseBody" IS NOT NULL THEN NULL
      ELSE "createdAt" + INTERVAL '5 minutes'
    END,
    "expiresAt" = "createdAt" + INTERVAL '24 hours';

ALTER TABLE "IdempotencyKey"
  ALTER COLUMN "expiresAt" SET NOT NULL;

CREATE INDEX "IdempotencyKey_expiresAt_idx" ON "IdempotencyKey"("expiresAt");
