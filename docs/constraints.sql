-- Creator Membership Platform — constraints.sql (LLD v1.0)
-- Things Prisma cannot express: triggers, CHECKs, partial indexes, exclusion constraints, expression indexes.
-- Apply inside a migration created with:  prisma migrate dev --create-only
-- then paste this file into the generated migration.sql (after the table-creation statements).
-- After applying, run `prisma migrate diff` to confirm Prisma does not try to drop any of these objects.
-- Table and column names are quoted because Prisma creates them in PascalCase / camelCase.

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ───────────────────────── 1. Ledger integrity ─────────────────────────

-- 1.1 Every ledger transaction must sum to zero (checked at COMMIT, after all its entries are inserted).
CREATE OR REPLACE FUNCTION ledger_check_zero_sum() RETURNS trigger AS $$
DECLARE
  s bigint;
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO s FROM "LedgerEntry" WHERE "txId" = NEW."txId";
  IF s <> 0 THEN
    RAISE EXCEPTION 'ledger transaction % does not sum to zero (sum = %)', NEW."txId", s
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_entry_zero_sum
  AFTER INSERT ON "LedgerEntry"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_check_zero_sum();

-- 1.2 Keep LedgerAccount.balance equal to the running sum of its entries.
-- The UPDATE also takes the row lock on the account, serialising concurrent postings.
CREATE OR REPLACE FUNCTION ledger_apply_entry() RETURNS trigger AS $$
BEGIN
  UPDATE "LedgerAccount" SET balance = balance + NEW.amount WHERE id = NEW."accountId";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ledger account % not found', NEW."accountId";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entry_apply
  BEFORE INSERT ON "LedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION ledger_apply_entry();

-- 1.3 Entry amounts are non-zero; balances stay >= 0 except for platform/external accounts
-- (LLD Section 3.4 listed EXTERNAL_PSP, PLATFORM_FEE, PLATFORM_DISPUTE_LOSS; PLATFORM_PROMO_POOL is added
--  because it is the funding source for promo credits and legitimately runs negative).
ALTER TABLE "LedgerEntry"
  ADD CONSTRAINT ledger_entry_amount_nonzero CHECK (amount <> 0);

ALTER TABLE "LedgerAccount"
  ADD CONSTRAINT ledger_account_balance_nonneg
  CHECK (balance >= 0 OR kind IN ('EXTERNAL_PSP', 'PLATFORM_FEE', 'PLATFORM_DISPUTE_LOSS', 'PLATFORM_PROMO_POOL'));

-- Account kind and owner must agree: user and creator accounts have an owner, platform accounts do not.
ALTER TABLE "LedgerAccount"
  ADD CONSTRAINT ledger_account_owner_matches_kind CHECK (
    (kind IN ('USER_SPENDABLE', 'USER_HELD', 'USER_PROMO', 'CREATOR_PENDING', 'CREATOR_PAYABLE', 'PAYOUT_CLEARING')
       AND "userId" IS NOT NULL)
    OR
    (kind IN ('PLATFORM_FEE', 'PLATFORM_PROMO_POOL', 'PLATFORM_DISPUTE_LOSS', 'EXTERNAL_PSP')
       AND "userId" IS NULL)
  );

-- Platform accounts (userId NULL) must be unique per kind; Postgres treats NULLs as distinct in @@unique.
CREATE UNIQUE INDEX ledger_account_platform_unique
  ON "LedgerAccount" (kind) WHERE "userId" IS NULL;

-- 1.4 Append-only tables: block UPDATE and DELETE (defence in depth; also REVOKE below).
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: table is append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_entry_append_only
  BEFORE UPDATE OR DELETE ON "LedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER ledger_transaction_append_only
  BEFORE UPDATE OR DELETE ON "LedgerTransaction"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER order_event_append_only
  BEFORE UPDATE OR DELETE ON "OrderEvent"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ───────────────────────── 2. Partial unique indexes ─────────────────────────

-- One active membership plan per creator (D-03).
CREATE UNIQUE INDEX membership_plan_one_active_per_creator
  ON "MembershipPlan" ("creatorId") WHERE active;

-- One live subscription per (user, creator).
CREATE UNIQUE INDEX subscription_one_live_per_pair
  ON "Subscription" ("userId", "creatorId")
  WHERE status IN ('INCOMPLETE', 'ACTIVE', 'PAST_DUE', 'CANCELING', 'DISPUTED');

-- A viewer can have only one ACTIVE session row per event or consultation order.
CREATE UNIQUE INDEX session_participant_active_event
  ON "SessionParticipant" ("eventId", "userId") WHERE status = 'ACTIVE' AND "eventId" IS NOT NULL;

CREATE UNIQUE INDEX session_participant_active_order
  ON "SessionParticipant" ("orderId", "userId") WHERE status = 'ACTIVE' AND "orderId" IS NOT NULL;

-- Conversations tied to an order are one per order (Prisma @unique already covers this; community threads have NULL).

-- ───────────────────────── 3. CHECK constraints ─────────────────────────

-- No self-dealing (LLD 8.5): the creator's profile id equals their user id, so a direct comparison works.
ALTER TABLE "Follow"       ADD CONSTRAINT follow_not_self        CHECK ("followerId" <> "creatorId");
ALTER TABLE "Subscription" ADD CONSTRAINT subscription_not_self  CHECK ("userId" <> "creatorId");
ALTER TABLE "Entitlement"  ADD CONSTRAINT entitlement_not_self   CHECK ("userId" <> "creatorId");
ALTER TABLE "Order"        ADD CONSTRAINT order_not_self         CHECK ("buyerId" <> "creatorId");
ALTER TABLE "Conversation" ADD CONSTRAINT conversation_not_self  CHECK ("buyerId" <> "creatorId");
ALTER TABLE "Block"        ADD CONSTRAINT block_not_self         CHECK ("blockerId" <> "blockedId");
ALTER TABLE "Referral"     ADD CONSTRAINT referral_not_self      CHECK ("referrerId" <> "refereeId");

-- Money and counters.
ALTER TABLE "MembershipPlan" ADD CONSTRAINT plan_price_positive      CHECK ("priceMinor" > 0);
ALTER TABLE "CreditPack"     ADD CONSTRAINT pack_values_positive     CHECK (credits > 0 AND "priceMinor" > 0);
ALTER TABLE "Payment"        ADD CONSTRAINT payment_amount_positive  CHECK ("amountMinor" > 0);
ALTER TABLE "Order"          ADD CONSTRAINT order_amount_nonneg      CHECK ("amountCredits" >= 0);
ALTER TABLE "EarningLot"     ADD CONSTRAINT lot_credits_positive     CHECK (credits > 0);
ALTER TABLE "Payout"         ADD CONSTRAINT payout_credits_positive  CHECK (credits > 0);
ALTER TABLE "CreatorDebt"    ADD CONSTRAINT debt_bounds              CHECK (credits > 0 AND "settledCredits" >= 0 AND "settledCredits" <= credits);

-- Service listing rules (LLD 3.5, SRS FR-CRT-03/05/06). Platform min/max bounds are Open (O-04):
-- enforce them in the service layer from configuration until the values are decided.
ALTER TABLE "ServiceListing" ADD CONSTRAINT listing_prices_nonneg CHECK (
  "priceDefault" >= 0 AND COALESCE("priceFollower", 0) >= 0 AND COALESCE("priceMember", 0) >= 0
);
ALTER TABLE "ServiceListing" ADD CONSTRAINT listing_per_minute_only_live CHECK (
  "pricingModel" = 'FIXED' OR type = 'LIVE_EVENT'
);
ALTER TABLE "ServiceListing" ADD CONSTRAINT listing_consultation_duration CHECK (
  type <> 'CONSULTATION' OR "durationMin" IN (15, 30, 60)
);

-- Live event limits (D-15).
ALTER TABLE "LiveEvent" ADD CONSTRAINT live_event_limits CHECK (
  "maxDurationMin" BETWEEN 1 AND 120 AND capacity BETWEEN 1 AND 500 AND "pricePerMinute" > 0
);

-- Slots are well-formed.
ALTER TABLE "AvailabilitySlot" ADD CONSTRAINT slot_range_valid CHECK ("endsAt" > "startsAt");
ALTER TABLE "Booking"          ADD CONSTRAINT booking_range_valid CHECK ("endsAt" > "startsAt");

-- Up to 10 media items per post (positions 0..9).
ALTER TABLE "PostMedia" ADD CONSTRAINT post_media_position_range CHECK (position BETWEEN 0 AND 9);

-- Media limits (D-15): photo up to 10 MB; video up to 500 MB and 10 minutes.
ALTER TABLE "MediaAsset" ADD CONSTRAINT media_size_limits CHECK (
  ("kind" = 'PHOTO' AND "sizeBytes" <= 10485760)
  OR ("kind" = 'VIDEO' AND "sizeBytes" <= 524288000 AND COALESCE("durationSec", 0) <= 600)
);

-- Creator opt-in consistency.
ALTER TABLE "CreatorProfile" ADD CONSTRAINT creator_nearby_requires_region CHECK (
  NOT "nearbyOptIn" OR "nearbyRegion" IS NOT NULL
);
ALTER TABLE "CreatorProfile" ADD CONSTRAINT creator_meet_notice_nonneg CHECK ("minMeetNoticeHours" >= 0);

-- Referral caps and feature-flag rollout.
ALTER TABLE "FeatureFlag" ADD CONSTRAINT flag_rollout_range CHECK ("rolloutPercent" BETWEEN 0 AND 100);

-- ───────────────────────── 4. Exclusion constraint ─────────────────────────

-- A creator cannot have overlapping availability slots (cancelled slots are ignored).
ALTER TABLE "AvailabilitySlot" ADD CONSTRAINT slot_no_overlap
  EXCLUDE USING gist (
    "creatorId" WITH =,
    tstzrange("startsAt", "endsAt") WITH &&
  ) WHERE (status <> 'CANCELLED');

-- ───────────────────────── 5. Search indexes ─────────────────────────

-- Full-text search over creator handle, bio and about ('simple' keeps it language-neutral).
-- Queries must use the same expression to hit this index:
--   WHERE to_tsvector('simple', coalesce(handle,'') || ' ' || coalesce(bio,'') || ' ' || coalesce(about,'')) @@ plainto_tsquery('simple', $1)
CREATE INDEX creator_profile_search_idx ON "CreatorProfile"
  USING gin (to_tsvector('simple', coalesce(handle, '') || ' ' || coalesce(bio, '') || ' ' || coalesce(about, '')));

-- Pending jobs are polled constantly: keep a small partial index for the hot path.
CREATE INDEX scheduled_job_due_idx ON "ScheduledJob" ("runAt") WHERE status = 'PENDING';

-- Unpublished outbox events are polled constantly.
CREATE INDEX outbox_unpublished_idx ON "OutboxEvent" (id) WHERE "publishedAt" IS NULL;

-- ───────────────────────── 6. Role permissions ─────────────────────────
-- Replace app_rw with the application database role. Ledger and audit tables are insert-only for it.

-- REVOKE UPDATE, DELETE, TRUNCATE ON "LedgerEntry", "LedgerTransaction", "AuditLog", "OrderEvent" FROM app_rw;
-- GRANT SELECT, INSERT ON "LedgerEntry", "LedgerTransaction", "AuditLog", "OrderEvent" TO app_rw;
-- LedgerAccount.balance is updated only by the ledger_apply_entry trigger; the app role still needs UPDATE on
-- that table for the trigger to run in its context unless the trigger function is declared SECURITY DEFINER.
-- Preferred: ALTER FUNCTION ledger_apply_entry() SECURITY DEFINER SET search_path = public;
--            then REVOKE UPDATE ON "LedgerAccount" FROM app_rw;

COMMIT;
