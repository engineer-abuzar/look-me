# Creator Membership Platform — Low-Level Design (LLD)

*Version 1.0 · Basis: SRS v1.0 and HLD v1.0 · Date: 3 December 2026 · Status: design baseline for implementation; vendor-specific details marked Open*

## 1. Purpose, scope and conventions

This LLD turns the HLD into implementable design: data model, ledger rules, state machines, background jobs, webhook handling, authorization, media and metering algorithms, and the REST API surface. It does not define UI layouts or vendor-specific adapter code; adapters are specified by the interface they must satisfy.

| Topic | Convention |
| --- | --- |
| IDs | String cuid, opaque to clients. Creators also have a unique public handle. |
| Time | PostgreSQL timestamptz in UTC; clients localize. |
| Money | Provider amounts are integer minor units plus ISO currency. Credits are integers with no fractions. One credit has a fixed configured currency value (credit\_value\_minor), so every provider amount converts to credits deterministically. The ledger is denominated in credits. |
| Enums | Prisma enums, UPPER\_SNAKE\_CASE. |
| Idempotency | Every POST that moves money or grants access requires an Idempotency-Key header. Every ledger transaction carries a unique idempotency key derived from its originating object. |
| Concurrency | Ledger and order changes lock affected rows with SELECT ... FOR UPDATE in a fixed order (ascending account id) to avoid deadlocks. Subscriptions and orders carry a version column for optimistic checks. |
| Deletion | User content is soft-deleted. Ledger, payment, dispute and audit rows are never deleted. Retention periods are Open (O-07). |
| API | REST under /v1, JSON, cursor pagination, errors as problem+json with a stable error code. |

## 2. Repository and module structure

```text
repo/
  apps/
    api/        NestJS (Express) HTTP API
    worker/     same codebase, worker entrypoint (outbox relay, scheduler, media jobs)
    mobile/     React Native + Expo visitor app
    web/        React dashboards: /creator and /admin route groups (separate builds allowed)
  packages/
    db/         Prisma schema, migrations, raw SQL (constraints, triggers)
    domain/     pure logic: ledger posting rules, state machines, pricing, access policy
    api-types/  OpenAPI-generated types and client shared by mobile and web
    adapters/   payments, verification, chat, calls, live, push, safety-scan (interfaces + vendor impls)
```

Design rules:

1. **Layering.** Controller, then service, then repository. Controllers validate input and map output only. Services own transaction boundaries. Repositories wrap Prisma.
2. **Pure domain package.** `packages/domain` performs no I/O. Ledger posting rules and state machines live there and are tested exhaustively.
3. **Module boundaries.** Modules (identity, membership, content, ledger, services, metering, discovery, notifications, safety, admin) talk through exported service interfaces and outbox events. A module does not write another module's tables.
4. **One transaction per mutation.** Any change that affects money or access commits its state change, ledger rows and outbox event in a single database transaction.
5. **Adapters isolate vendors.** Only `packages/adapters` imports vendor SDKs. Everything else depends on the adapter interfaces in Section 7.4.

## 3. Data model

Money- and access-critical models are given as Prisma excerpts (relations omitted for brevity). Other tables are listed with key fields and constraints. Constraints that Prisma cannot express (partial unique indexes, CHECK constraints, triggers) are applied as raw SQL in `packages/db`.

### 3.1 Identity, creators and social graph

| Table | Key fields | Constraints and indexes |
| --- | --- | --- |
| User | id, email, displayName, status (ACTIVE, SUSPENDED, DELETED), adultConfirmedAt, city, region, interests\[\], personalizationOn, createdAt | unique(email); adultConfirmedAt required at registration |
| AuthIdentity | userId, provider, subject, passwordHash (if local) | unique(provider, subject). Identity provider is Open (O-05); the table lets the provider change. |
| CreatorProfile | userId, handle, bio, about, status (PENDING\_VERIFICATION, ACTIVE, SUSPENDED), nearbyOptIn, nearbyCity, nearbyRegion, meetOptIn, minMeetNoticeHours, greetingEnabled, greetingText, greetingDelayMin, greetingLinkType, greetingLinkId, payoutKycStatus | unique(userId), unique(handle); index(nearbyOptIn, nearbyRegion, nearbyCity); tsvector index on handle, bio, about |
| VerificationRecord | userId, kind (AGE, IDENTITY, PAYOUT\_KYC), status, provider, providerRef, verifiedAt | index(userId, kind) |
| WishlistItem | creatorUserId, title, description, imageAssetId, sortOrder | display-only at launch |
| AdminUser | id, email, role (SUPPORT, MODERATOR, FINANCE, SUPER\_ADMIN), status, totpSecretEncrypted, createdAt | unique(email); separate table and auth from User |
| Follow | followerId, creatorUserId, createdAt | unique(followerId, creatorUserId); CHECK follower is not creator |
| Block | blockerId, blockedId, createdAt | unique(blockerId, blockedId) |
| RecommendationFeedback | userId, creatorUserId, kind (NOT\_INTERESTED), createdAt | unique(userId, creatorUserId, kind) |

### 3.2 Membership and entitlement

```prisma
enum SubscriptionStatus { INCOMPLETE ACTIVE PAST_DUE CANCELING EXPIRED REFUNDED DISPUTED }

model MembershipPlan {
  id         String   @id @default(cuid())
  creatorId  String
  priceMinor Int
  currency   String
  active     Boolean  @default(true)
  createdAt  DateTime @default(now())
  // raw SQL: unique(creatorId) WHERE active
}

model Subscription {
  id                     String             @id @default(cuid())
  userId                 String
  creatorId              String
  planId                 String
  status                 SubscriptionStatus
  providerSubscriptionId String?            @unique
  currentPeriodStart     DateTime
  currentPeriodEnd       DateTime
  graceUntil             DateTime?
  cancelAtPeriodEnd      Boolean            @default(false)
  version                Int                @default(0)
  createdAt              DateTime           @default(now())
  @@index([userId, creatorId])
  // raw SQL: unique(userId, creatorId) WHERE status IN ('ACTIVE','PAST_DUE','CANCELING')
}

model Entitlement {
  id             String    @id @default(cuid())
  userId         String
  creatorId      String
  subscriptionId String
  validUntil     DateTime
  revokedAt      DateTime?
  updatedAt      DateTime  @updatedAt
  @@unique([userId, creatorId])
}
```

`Entitlement` is the only table consulted by the content access check. It is written only by the membership service, in the same transaction that changes the subscription. If the payment provider is unavailable, entitlement reads still work because they depend on this table alone.

Other tables: **Payment** (id, userId, kind TOPUP or MEMBERSHIP, provider, providerPaymentId unique, amountMinor, currency, status, subscriptionId, creditPackId, creditsGranted, createdAt) and **Dispute** (id, paymentId, providerDisputeId unique, status, dueBy, outcome, openedAt, closedAt).

### 3.3 Content and media

```prisma
enum MediaState { UPLOADING UPLOADED VALIDATING SCANNING PROCESSING READY HELD REJECTED }

model MediaAsset {
  id            String     @id @default(cuid())
  ownerId       String
  kind          String     // PHOTO or VIDEO
  state         MediaState @default(UPLOADING)
  originalKey   String     // private bucket
  previewKey    String?    // blurred preview, delivery-safe
  variants      Json?      // renditions, HLS manifest key
  mime          String
  sizeBytes     BigInt
  durationSec   Int?
  scanResult    String?
  failureReason String?
  createdAt     DateTime   @default(now())
  @@index([ownerId, state])
}
```

| Table | Key fields | Constraints and indexes |
| --- | --- | --- |
| Post | id, creatorId, type (TEXT, PHOTO, VIDEO), body, access (PUBLIC, MEMBERS), status (DRAFT, PROCESSING, PUBLISHED, HIDDEN, REMOVED), publishedAt | index(creatorId, publishedAt desc); CHECK media posts have 1 to 10 PostMedia rows |
| PostMedia | postId, mediaAssetId, position | unique(postId, position) |

### 3.4 Ledger

```prisma
enum LedgerAccountKind {
  USER_SPENDABLE USER_HELD USER_PROMO
  CREATOR_PENDING CREATOR_PAYABLE PAYOUT_CLEARING
  PLATFORM_FEE PLATFORM_PROMO_POOL PLATFORM_DISPUTE_LOSS EXTERNAL_PSP
}

model LedgerAccount {
  id      String            @id @default(cuid())
  kind    LedgerAccountKind
  userId  String?           // null for platform accounts
  balance BigInt            @default(0)
  @@unique([kind, userId])
}

model LedgerTransaction {
  id             String   @id @default(cuid())
  type           String   // TOPUP, HOLD, RELEASE, REFUND, ...
  idempotencyKey String   @unique
  refType        String   // PAYMENT, ORDER, SESSION, REFERRAL, PAYOUT, DISPUTE, ADJUSTMENT
  refId          String
  reversesTxId   String?  @unique
  memo           String?
  createdAt      DateTime @default(now())
  entries        LedgerEntry[]
  @@index([refType, refId])
}

model LedgerEntry {
  id        BigInt @id @default(autoincrement())
  txId      String
  accountId String
  amount    BigInt // signed credits; positive adds to the account
  @@index([accountId, id])
}
```

Database-enforced rules (raw SQL): a deferred constraint trigger requires the entries of each transaction to sum to zero; a trigger keeps `LedgerAccount.balance` equal to the running sum of its entries; a CHECK keeps balances at or above zero for every kind except `EXTERNAL_PSP`, `PLATFORM_FEE` and `PLATFORM_DISPUTE_LOSS`; UPDATE and DELETE on `LedgerEntry` and `LedgerTransaction` are revoked from the application role. Corrections are new reversing transactions, never edits.

**EarningLot** tracks creator earnings so hold periods and clawbacks apply per earning: id, creatorId, credits, sourceTxId, orderId or paymentId, availableAt (release time plus the payout hold period), status (PENDING, PAYABLE, PAID, CLAWED\_BACK), settleTxId. **CreatorDebt** records clawback shortfalls (creatorId, credits, sourceDisputeId, settledCredits) netted against future lots. **Payout** (id, creatorId, credits, status REQUESTED, SENT, PAID, FAILED, providerRef, periodMonth, createdAt). **CreditPack** (id, credits, priceMinor, currency, active).

### 3.5 Services, orders and real-time

```prisma
enum OrderType { MESSAGING CUSTOM_REQUEST CONSULTATION LIVE_EVENT MEET }

model Order {
  id            String    @id @default(cuid())
  type          OrderType
  buyerId       String
  creatorId     String
  listingId     String?
  status        String    // validated against the per-type state machine in packages/domain
  amountCredits BigInt
  holdTxId      String?
  dueAt         DateTime? // next deadline, mirrors the pending ScheduledJob
  metadata      Json
  version       Int       @default(0)
  createdAt     DateTime  @default(now())
  @@index([buyerId, createdAt])
  @@index([creatorId, status])
}
```

| Table | Key fields | Constraints and indexes |
| --- | --- | --- |
| ServiceListing | id, creatorId, type, title, description, priceDefault, priceFollower, priceMember, durationMin, pricingModel (FIXED, PER\_MINUTE), active | CHECK prices within platform min/max (Open O-04); PER\_MINUTE only for LIVE\_EVENT; durationMin in (15, 30, 60) for CONSULTATION |
| AvailabilitySlot | id, creatorId, listingId, startsAt, endsAt, status (OPEN, BOOKED, CANCELLED) | exclusion constraint: no overlapping slots per creator |
| Booking | orderId, slotId, mode (AUDIO, VIDEO), startsAt, endsAt, providerRoomId | unique(slotId) |
| CustomRequest | orderId, brief, quoteCredits, deliveryDueAt, deliveredAt, approvalDeadline, disputeReason | unique(orderId) |
| MeetRequest | orderId, proposedDates (json), note, region, feeCredits, confirmedAt, buyerFeedback, creatorFeedback | unique(orderId); requires both parties' IDENTITY verification at insert |
| LiveEvent | id, creatorId, listingId, startsAt, maxDurationMin (120), capacity (500), pricePerMinute, status (SCHEDULED, LIVE, ENDED, CANCELLED), providerRoomId | index(startsAt) |
| SessionParticipant | id, kind (EVENT, CONSULTATION), eventId or orderId, userId, joinedAt, lastHeartbeatAt, leftAt, minutesBilled, status (ACTIVE, ENDED, REVOKED) | unique(kind, eventId, userId) while ACTIVE |
| NotifyMe | userId, eventId, createdAt | unique(userId, eventId) |
| Conversation | id, kind (COMMUNITY, ORDER, MEET), orderId, buyerId, creatorId | unique(orderId) for ORDER and MEET kinds |
| Message | id, conversationId, senderId, body, kind (TEXT, MEDIA, SYSTEM), createdAt | index(conversationId, id) |

### 3.6 Trust and safety, audit, referrals

| Table | Key fields | Constraints and indexes |
| --- | --- | --- |
| Report | id, reporterId, targetType, targetId, category, priority (CRITICAL, HIGH, NORMAL), status (OPEN, IN\_REVIEW, ACTIONED, DISMISSED), createdAt, firstResponseAt | index(status, priority, createdAt) |
| ModerationAction | id, reportId, adminId, action (RESTRICT\_CONTENT, SUSPEND\_USER, SUSPEND\_CREATOR, REINSTATE), targetType, targetId, reason, createdAt |  |
| Appeal | id, actionId, userId, status, decidedBy, decidedAt | unique(actionId): one appeal per action |
| AuditLog | id, adminId, action, targetType, targetId, before (json), after (json), ip, createdAt | append-only: UPDATE and DELETE revoked |
| ReferralCode | userId, code | unique(code), unique(userId) |
| Referral | id, referrerId, refereeId, status (PENDING, QUALIFIED, REWARDED, REJECTED), qualifyingPaymentId, holdUntil, rewardTxIds | unique(refereeId); CHECK referrerId differs from refereeId |

### 3.7 Platform tables

```prisma
model OutboxEvent {
  id            BigInt    @id @default(autoincrement())
  type          String
  aggregateType String
  aggregateId   String
  payload       Json
  createdAt     DateTime  @default(now())
  publishedAt   DateTime?
  attempts      Int       @default(0)
  @@index([publishedAt, id])
}

enum JobStatus { PENDING RUNNING DONE FAILED DEAD }

model ScheduledJob {
  id        String    @id @default(cuid())
  type      String
  runAt     DateTime
  payload   Json
  dedupeKey String    @unique
  status    JobStatus @default(PENDING)
  attempts  Int       @default(0)
  lockedBy  String?
  lockedAt  DateTime?
  lastError String?
  @@index([status, runAt])
}

enum WebhookStatus { RECEIVED PROCESSED FAILED }

model WebhookEvent {
  id          String        @id @default(cuid())
  provider    String
  eventId     String
  type        String
  payload     Json
  status      WebhookStatus @default(RECEIVED)
  receivedAt  DateTime      @default(now())
  processedAt DateTime?
  @@unique([provider, eventId])
}
```

| Table | Key fields | Notes |
| --- | --- | --- |
| FeatureFlag | key, enabled, regions\[\], rolloutPercent | Offline meetings flag is evaluated per region. |
| Notification | id, userId, type, payload, readAt, createdAt, pushSentAt | Activity feed and unread badge read from here. |
| PushToken | userId, token, platform, lastSeenAt | unique(token) |
| IdempotencyKey | key, userId, requestHash, responseStatus, responseBody, createdAt | unique(userId, key); rows expire after 24 hours |

## 4. Ledger design

### 4.1 Posting rules

Gross credits are split as `fee = round(gross * commissionBps / 10000)` and `net = gross - fee`. `commissionBps` is configuration (about 2000, Open O-03). Promo credits are spent before spendable credits. Every row below is one ledger transaction whose entries sum to zero.

| Event | Movement | Idempotency key |
| --- | --- | --- |
| Credit top-up confirmed | EXTERNAL\_PSP to USER\_SPENDABLE (credits of the pack) | topup:{paymentId} |
| Membership payment confirmed | EXTERNAL\_PSP to CREATOR\_PENDING (net) and PLATFORM\_FEE (fee); amount converted to credits at the fixed credit value | membership:{paymentId} |
| Order accepted or booked (hold) | USER\_PROMO then USER\_SPENDABLE to USER\_HELD | hold:{orderId} |
| Order completed (release) | USER\_HELD to CREATOR\_PENDING (net) and PLATFORM\_FEE (fee); an EarningLot is created | release:{orderId} |
| Cancellation, timeout or dispute won by buyer | USER\_HELD back to USER\_SPENDABLE and USER\_PROMO in the original proportion | refund:{orderId}:{n} |
| Metered minute | USER\_HELD to CREATOR\_PENDING (net) and PLATFORM\_FEE (fee); an EarningLot per minute batch | meter:{participantId}:{minuteIndex} |
| Referral reward after hold | PLATFORM\_PROMO\_POOL to USER\_PROMO | promo:{referralId}:{userId} |
| Lot hold period elapsed | CREATOR\_PENDING to CREATOR\_PAYABLE for the lot | settle:{lotId} |
| Payout requested | CREATOR\_PAYABLE to PAYOUT\_CLEARING | payout:{payoutId} |
| Payout confirmed | PAYOUT\_CLEARING to EXTERNAL\_PSP | payout-paid:{payoutId} |
| Payout failed | PAYOUT\_CLEARING to CREATOR\_PAYABLE | payout-failed:{payoutId} |
| Chargeback on a top-up | USER\_SPENDABLE to EXTERNAL\_PSP for the unspent part; the spent part goes to PLATFORM\_DISPUTE\_LOSS and, where lots still exist, matching CREATOR\_PENDING or CREATOR\_PAYABLE amounts move to PLATFORM\_DISPUTE\_LOSS (otherwise a CreatorDebt row is created) | dispute:{disputeId}:topup |
| Chargeback on a membership payment | CREATOR\_PENDING and PLATFORM\_FEE to EXTERNAL\_PSP for the unpaid part; remainder as CreatorDebt | dispute:{disputeId}:membership |
| Admin adjustment | Named accounts, reason required, FINANCE or SUPER\_ADMIN only, audited | adjust:{adjustmentId} |

Promo credits are never moved to CREATOR\_PAYABLE-eligible withdrawal by the user; they can only be spent on orders. Creator earnings funded by promo credits are recorded in the same way and are paid from the PLATFORM\_PROMO\_POOL budget.

### 4.2 Posting algorithm

1. Open a database transaction.
2. Insert the `LedgerTransaction` with its idempotency key. On unique violation, load and return the existing result; nothing else runs.
3. Lock the affected `LedgerAccount` rows in ascending id order with FOR UPDATE.
4. Verify preconditions in domain code (sufficient balance, state machine allows the event).
5. Insert the `LedgerEntry` rows; triggers verify the zero-sum rule and update balances.
6. Update the owning object (order, payment, subscription, lot) and insert the outbox event.
7. Commit. Side effects (notifications, push) run later from the outbox.

### 4.3 Reads and reconciliation

- The visitor's displayed balance is `USER_SPENDABLE + USER_PROMO` and held credits shown separately. Reads use `LedgerAccount.balance` and are never computed in the client.
- A nightly job verifies that each account balance equals the sum of its entries and that all balances across accounts sum to zero. A mismatch raises a critical alert and pauses payouts.
- A daily job compares the provider's settlement report with `Payment` and `Dispute` rows and records differences as reconciliation exceptions in the admin dashboard.

## 5. State machines

Each machine is a pure function in `packages/domain`: `transition(state, event, actor, now)` returns the next state plus the ledger operations, jobs and outbox events to write. Services apply the result in one transaction. An invalid transition is rejected with a stable error code and changes nothing.

### 5.1 Subscription

| From | Event | To | Effects |
| --- | --- | --- | --- |
| none | Checkout started | INCOMPLETE | Payment row PENDING |
| INCOMPLETE | Payment succeeded | ACTIVE | Create or extend Entitlement to the period end; post membership ledger transaction; outbox MembershipActivated; schedule greeting |
| ACTIVE | Renewal succeeded | ACTIVE | Extend period and entitlement; post ledger transaction |
| ACTIVE | Renewal failed | PAST\_DUE | graceUntil = period end + 3 days; entitlement validUntil = graceUntil; schedule GRACE\_EXPIRE; notify user |
| PAST\_DUE | Renewal succeeded | ACTIVE | Clear grace; extend period and entitlement |
| PAST\_DUE | Grace elapsed | EXPIRED | Entitlement ends |
| ACTIVE | User cancels | CANCELING | cancelAtPeriodEnd = true; access continues to period end; schedule PERIOD\_END\_EXPIRE |
| CANCELING | User resumes before period end | ACTIVE | Clear cancelAtPeriodEnd |
| CANCELING | Period end reached | EXPIRED | Entitlement ends |
| ACTIVE, PAST\_DUE, CANCELING | Refund issued | REFUNDED | Entitlement revoked |
| any active state | Dispute opened | DISPUTED | Entitlement suspended (revokedAt set) pending the outcome |
| DISPUTED | Dispute won | ACTIVE or EXPIRED | Entitlement restored if the paid period has not ended |
| DISPUTED | Dispute lost | EXPIRED | Ledger reversal per Section 7.3 |

**Access never depends on job timing.** The access check reads `Entitlement` and compares `validUntil` with the current time, so an expiry job that runs late changes status and notifications but never grants extra access.

### 5.2 Order state machines

The `status` column holds one of the values below for its order type. Hold and release refer to the ledger rules in Section 4.1.

| Type | Path | Rules |
| --- | --- | --- |
| MESSAGING | HELD, then ACTIVE, then COMPLETED; or HELD, then REFUNDED | Purchase holds credits and opens the thread. First creator reply moves it to ACTIVE and schedules completion at the service duration, which releases credits. No creator reply within 48 hours refunds automatically; the buyer may also cancel before the first reply for a refund. |
| CUSTOM\_REQUEST | REQUESTED, then QUOTED, then ACCEPTED, then DELIVERED, then COMPLETED; side exits DECLINED, CANCELLED, EXPIRED, REFUNDED, DISPUTED | Cancel before acceptance is free. A quote expires after a configured period (proposed 7 days). Acceptance holds the quoted credits. If the creator has not delivered by the delivery date the order is refunded. After delivery the buyer has 72 hours to approve or dispute; silence auto-approves and releases. A dispute freezes the hold; an admin resolves it as released to the creator or refunded to the buyer. |
| CONSULTATION | BOOKED, then IN\_PROGRESS, then COMPLETED; side exits CANCELLED\_BY\_BUYER, CANCELLED\_BY\_CREATOR, NO\_SHOW\_BUYER, NO\_SHOW\_CREATOR | Booking holds credits and reserves the slot. Buyer cancels 24 hours or more before start: refund. Buyer cancels inside 24 hours or does not join: credits released to the creator. Creator cancels or does not join: refund. A no-show check runs shortly after start (proposed 10 minutes) using session participation records. |
| LIVE\_EVENT | JOINED, then ACTIVE, then ENDED; or REVOKED\_NO\_FUNDS | No up-front hold of the full price. Metering holds and releases credits minute by minute (Section 10). Used minutes are not refundable. If the creator cancels the event or does not start it, no credits are taken from viewers. |
| MEET | REQUESTED, then ACCEPTED or DECLINED or COUNTER\_PROPOSED; then MEETING\_PASSED, then COMPLETED or ISSUE\_REPORTED | Submitting holds the fee after the terms are displayed. Decline or buyer rejection of a counter refunds. After the meeting date both parties may leave feedback or report an issue; no issue within 72 hours completes the order and releases the fee. An issue freezes the hold for admin review. Cancellation and refund terms are Open (O-08). Creation is blocked unless the region flag is on and both parties have IDENTITY verification. |

### 5.3 Reports and appeals

Report: OPEN, then IN\_REVIEW, then ACTIONED or DISMISSED. A moderation action creates an AuditLog row and may suspend an account or hide a post. Appeal: one per action, SUBMITTED then UPHELD or REVERSED; reversing reinstates the target and is audited.

## 6. Background processing

### 6.1 Outbox relay

Workers run a relay loop: select unpublished events ordered by id with `FOR UPDATE SKIP LOCKED` (batch of 100), dispatch each to the in-process handlers (notifications, push, activity fan-out, greeting scheduling, search updates), then set `publishedAt`. Handlers are idempotent on the event id. A failing event is retried with backoff and marked dead after 10 attempts, which raises an alert.

### 6.2 Scheduler

```sql
UPDATE "ScheduledJob" SET status = 'RUNNING', "lockedBy" = $worker, "lockedAt" = now()
WHERE id IN (
  SELECT id FROM "ScheduledJob"
  WHERE status = 'PENDING' AND "runAt" <= now()
  ORDER BY "runAt" LIMIT $batch FOR UPDATE SKIP LOCKED)
RETURNING *;
```

- Jobs are inserted in the same transaction as the state change that requires them, with a `dedupeKey` such as `grace:{subscriptionId}:{periodEnd}`.
- **A job is a hint; state is the truth.** Every handler reloads the object and acts only if the state still calls for it, so superseded jobs do nothing.
- Failure: attempts increase and `runAt` moves out by exponential backoff (30 seconds doubling, capped at 1 hour). After 8 attempts the job becomes DEAD and alerts.
- A sweeper returns jobs stuck in RUNNING for more than 5 minutes to PENDING.
- Recurring jobs reschedule their next run when they finish.

### 6.3 Job catalog

| Job type | Created when | Due | Action |
| --- | --- | --- | --- |
| WEBHOOK\_PROCESS | Webhook stored | Immediately | Apply provider event (Section 7.2) |
| GRACE\_EXPIRE | Renewal failed | graceUntil | Expire subscription if still PAST\_DUE |
| PERIOD\_END\_EXPIRE | Cancellation | Period end | Expire if still CANCELING |
| RENEWAL\_CHARGE | Period start (only if AD-03 fallback is chosen) | Period end | Charge stored payment method |
| GREETING\_SEND | Follow or membership start | Creator's configured delay | Send automated greeting labelled as automated |
| MESSAGING\_REPLY\_TIMEOUT | Messaging purchase | +48 hours | Refund if no creator reply |
| MESSAGING\_COMPLETE | First creator reply | + service duration | Release credits |
| QUOTE\_EXPIRE | Quote sent | + quote validity | Expire request |
| DELIVERY\_TIMEOUT | Quote accepted | Delivery date | Refund if undelivered |
| APPROVAL\_AUTO | Delivery | +72 hours | Auto-approve and release |
| CONSULT\_NOSHOW\_CHECK | Booking | Start + grace | Decide no-show outcome |
| CONSULT\_COMPLETE | Session started | Slot end | Release credits |
| EVENT\_REMINDER | Notify Me subscribed | Event start minus lead time | Send reminder |
| METER\_TICK | Participant joins | Every 60 seconds | Meter one minute (Section 10) |
| MEET\_DATE\_PASSED | Meet accepted | Meeting date | Open feedback window |
| MEET\_AUTO\_COMPLETE | Date passed | +72 hours | Complete if no issue reported |
| REFERRAL\_RELEASE | Qualifying purchase | +7 days | Grant promo credits if payment not disputed or refunded and caps allow |
| EARNING\_SETTLE | Lot created | availableAt | Move lot to payable |
| PAYOUT\_RUN | Monthly | First of month | Create payouts for KYC-complete creators above the minimum |
| RECONCILE\_LEDGER, RECONCILE\_PSP | Recurring | Nightly, daily | Section 4.3 |
| MEDIA\_PROCESS | Upload completed | Immediately | Section 9 |
| CLEANUP | Recurring | Daily | Delete stale uploads, expired idempotency keys |

## 7. Payments and webhooks

### 7.1 Checkout creation

`POST /v1/checkout/membership` and `POST /v1/checkout/credits` accept only identifiers (creator id or pack id). The server loads the plan or pack, rejects self-purchase, blocked pairs and duplicate active subscriptions, creates a `Payment` row (PENDING), asks the payment adapter for a checkout session carrying the payment id as metadata, and returns the checkout URL. The mobile app opens the URL in the system browser or an in-app web view. Prices always come from the database, never from the client.

### 7.2 Webhook pipeline

1. Endpoint `/v1/webhooks/{provider}` reads the raw body and verifies the provider signature through the adapter. Failure returns 400 and stores nothing.
2. Insert `WebhookEvent` with `ON CONFLICT (provider, eventId) DO NOTHING`. A duplicate returns 200 immediately.
3. Insert a `WEBHOOK_PROCESS` job and return 200 quickly.
4. The processor maps the event in one transaction, verifies that the referenced payment exists and that amount and currency match, applies the state machine, writes ledger rows with idempotency keys, then marks the event PROCESSED.
5. Out-of-order delivery is tolerated: state machines ignore events that do not advance the object, and the processor may fetch the current object from the provider when an event looks stale.

| Provider-neutral event | Action |
| --- | --- |
| payment.succeeded | Mark Payment SUCCEEDED; top-up grants credits; membership activates subscription |
| payment.failed | Mark Payment FAILED; if renewal, subscription moves to PAST\_DUE |
| subscription.renewed, subscription.renewal\_failed, subscription.canceled | Apply subscription transitions (5.1) |
| refund.created | Reverse ledger as in 7.3 and update subscription or credits |
| dispute.opened, dispute.closed | Chargeback handling (7.3) |
| payout.paid, payout.failed | Post payout ledger transactions and update Payout |

### 7.3 Chargebacks and refunds

1. On `dispute.opened`: create `Dispute`, mark the subscription DISPUTED (entitlement suspended) or, for a top-up, freeze the unspent credits by moving them from USER\_SPENDABLE into a held state through a ledger transaction, and open an admin case with the provider's evidence deadline.
2. Admins submit evidence through the payment adapter before the deadline.
3. On `dispute.closed` as won: reverse the freeze and restore the entitlement if the paid period is still running.
4. On lost: apply the chargeback rows in Section 4.1, set the account to purchase-restricted when credits had been spent, claw back creator lots first from PENDING, then PAYABLE, and record any remainder as `CreatorDebt`.
5. Dispute counts and rates are exported as metrics because provider dispute thresholds affect account standing.

Refunds follow the same reversal rules and are always initiated by an admin or by a policy rule, never by the client.

### 7.4 Adapter interfaces

```ts
interface PaymentsAdapter {
  createCheckoutSession(input: { paymentId: string; kind: 'MEMBERSHIP' | 'CREDITS'; amountMinor: number; currency: string; returnUrl: string }): Promise<{ url: string; providerRef: string }>;
  cancelSubscription(providerSubscriptionId: string, atPeriodEnd: boolean): Promise<void>;
  createRefund(providerPaymentId: string, amountMinor?: number): Promise<{ providerRef: string }>;
  submitDisputeEvidence(providerDisputeId: string, evidence: object): Promise<void>;
  createPayout(input: { creatorId: string; credits: number; amountMinor: number; currency: string }): Promise<{ providerRef: string }>;
  verifyWebhook(headers: Record<string, string>, rawBody: Buffer): NormalizedEvent;
  fetchObject(kind: 'PAYMENT' | 'SUBSCRIPTION' | 'DISPUTE', providerRef: string): Promise<object>;
}
interface VerificationAdapter {
  startCheck(input: { userId: string; kind: 'AGE' | 'IDENTITY' | 'PAYOUT_KYC' }): Promise<{ url: string; providerRef: string }>;
  verifyWebhook(headers: Record<string, string>, rawBody: Buffer): NormalizedEvent;
}
interface ChatAdapter { ensureChannel(conversationId: string, memberIds: string[]): Promise<void>; issueToken(userId: string): Promise<string>; closeChannel(conversationId: string): Promise<void>; }
interface CallAdapter { createRoom(bookingId: string): Promise<{ roomId: string }>; issueJoinToken(roomId: string, userId: string, role: 'HOST' | 'GUEST', ttlSec: number): Promise<string>; endRoom(roomId: string): Promise<void>; getUsage(roomId: string): Promise<{ participants: { userId: string; seconds: number }[] }>; }
interface LiveAdapter { createStream(eventId: string): Promise<{ roomId: string }>; issuePublishToken(roomId: string, creatorId: string, ttlSec: number): Promise<string>; issuePlaybackToken(roomId: string, userId: string, ttlSec: number): Promise<string>; revoke(roomId: string, userId: string): Promise<void>; endStream(roomId: string): Promise<void>; getUsage(roomId: string): Promise<{ viewers: { userId: string; seconds: number }[] }>; }
interface PushAdapter { send(tokens: string[], payload: { title: string; body: string; data: object }): Promise<{ invalidTokens: string[] }>; }
interface SafetyScanAdapter { scan(objectKey: string, kind: 'PHOTO' | 'VIDEO'): Promise<'CLEAR' | 'MATCH' | 'ERROR'>; }
```

Provider selection is Open (O-02, O-05). Each adapter must provide a contract test suite that any vendor implementation passes.

## 8. Authentication and authorization

### 8.1 Authentication

- **Users:** short-lived access token (15 minutes) and a rotating refresh token (30 days, stored hashed, revoked on reuse). The token carries only user id and session id.
- **Admins:** separate signing key and cookie session (8 hours), TOTP MFA at sign-in, IP allowlist or VPN at the admin ingress, separate rate limits.
- No client-supplied role or capability is trusted. Guards load user status, creator status and admin role from the database for each protected request. A short Redis cache of user status is allowed and is invalidated by status changes; entitlements are never cached across requests.

### 8.2 Content access policy

```ts
async function canViewPost(viewer: Viewer | null, post: Post): Promise<Decision> {
  if (post.status !== 'PUBLISHED') return viewer?.id === post.creatorId ? allow('OWNER') : deny('NOT_VISIBLE');
  if (viewer && await isBlocked(post.creatorId, viewer.id)) return deny('BLOCKED');
  if (post.access === 'PUBLIC') return allow('PUBLIC');
  if (!viewer) return preview('SIGN_IN_REQUIRED');
  if (viewer.id === post.creatorId) return allow('OWNER');
  const e = await entitlements.find(viewer.id, post.creatorId);
  if (e && !e.revokedAt && e.validUntil > now()) return allow('MEMBER');
  return preview('MEMBERSHIP_REQUIRED');
}
```

The same decision function is used by the post endpoint, the media delivery endpoint and notification deep links, so there is a single place where access is defined. Similar policy functions cover conversation membership, order participation, live event join and booking join.

### 8.3 Admin permission matrix (proposed, closes O-06 once approved)

| Capability | SUPPORT | MODERATOR | FINANCE | SUPER\_ADMIN |
| --- | --- | --- | --- | --- |
| View accounts and creator profiles | Yes | Yes | Yes | Yes |
| Handle reports, restrict content | No | Yes | No | Yes |
| Suspend or reinstate accounts | No | Yes | No | Yes |
| Decide appeals | No | Yes | No | Yes |
| View payments, ledger, payouts | No | No | Yes | Yes |
| Resolve order disputes, chargebacks | No | No | Yes | Yes |
| Ledger adjustments | No | No | Yes | Yes |
| Manage feature and region flags | No | No | No | Yes |
| Manage admin users and roles | No | No | No | Yes |

Every privileged action is checked by role and written to `AuditLog` in the same transaction as the change.

### 8.4 Rate limits and abuse controls

| Endpoint group | Limit (proposed) |
| --- | --- |
| Sign-in, registration, token refresh | 10 per minute per IP and per account |
| Checkout creation | 5 per minute per user |
| Messages | 30 per minute per user |
| Reports | 10 per hour per user |
| Admin API | 120 per minute per admin |
| Webhooks | Exempt from rate limit; protected by signature verification |

### 8.5 Idempotency and self-dealing checks

- The idempotency middleware stores the request hash and response for each (user, key) for 24 hours. The same key with a different body returns 422.
- Self-dealing is blocked in services and by constraints: a creator cannot follow, subscribe to, book or message-buy from their own profile; a referrer cannot be the referee; the same device or payment fingerprint cannot generate more than one referral reward.

## 9. Media pipeline and delivery

### 9.1 Upload

1. `POST /v1/media/uploads` with kind, mime type, size and duration. The server validates against SRS limits (photo up to 10 MB; video up to 10 minutes and 500 MB; up to 10 items per post), creates `MediaAsset` in UPLOADING and returns a presigned upload (single request for photos, multipart for video) valid for 15 minutes with a content-length range.
2. The client uploads directly to the private bucket.
3. `POST /v1/media/{id}/complete` moves the asset to UPLOADED and creates a `MEDIA_PROCESS` job.

### 9.2 Processing stages

| Stage | State | Work | Failure |
| --- | --- | --- | --- |
| Validate | VALIDATING | Verify real file type by content, size, duration, dimensions; strip metadata such as EXIF | REJECTED with reason |
| Safety scan | SCANNING | Call `SafetyScanAdapter` if enabled for the region (Open O-09); MATCH moves the asset to HELD and creates a CRITICAL report in the admin queue; ERROR retries, then HELD | HELD |
| Process | PROCESSING | Photos: web renditions and a blurred preview generated from the pixels; videos: transcode to streaming renditions and a blurred poster frame; thumbnails | Retry, then REJECTED |
| Ready | READY | Store keys, metadata (type, duration, item count) | none |

The blurred preview is a separate file written to a delivery-safe location. It is generated by re-encoding at low resolution with blur applied, never by applying blur in the client to the original, so a viewer without entitlement cannot recover the original from it.

A post stays in PROCESSING until all its media are READY, then can be published. Publishing writes an outbox event that fans out to the activity feeds of followers.

### 9.3 Authorized delivery

- Originals and streaming segments live in a private bucket. Viewers receive only renditions, never the original upload.
- `GET /v1/posts/{id}` runs `canViewPost`. On ALLOW it returns short-lived signed CDN URLs for the renditions (photos) or a signed manifest and cookie scoped to the post's path prefix (video), valid for about 5 minutes and bound to the post. On PREVIEW it returns only the blurred preview URL, media type, duration or item count, and the price or membership prompt.
- Clients refresh signed access by calling the endpoint again, so each refresh re-checks entitlement. Revocation therefore takes effect within the signed URL lifetime (accepted trade-off; shorten the lifetime if required).
- The mobile app must not persist signed URLs or downloaded protected media beyond the session cache.

## 10. Real-time sessions and metering

### 10.1 Chat

A `Conversation` is created by the backend only: COMMUNITY when an eligible visitor buys a messaging service, ORDER for custom requests, MEET after acceptance. Sending a message checks conversation membership, block status and order state. The chat adapter issues a short-lived chat token after these checks; the provider is never the authority on who may talk. Automated greetings are stored as messages with kind AUTOMATED and shown with an automated label.

### 10.2 Consultations

The booking join endpoint issues a call join token only to the buyer and creator of a BOOKED order, from 5 minutes before the slot until the slot end. The room ends at the slot end. Join and leave events are stored as `SessionParticipant` rows and feed the no-show check in Section 5.2.

### 10.3 Live events

- The creator starts the event; status moves to LIVE, a stream is created through `LiveAdapter` and a job ends the event at the maximum duration (2 hours).
- Join checks, in one transaction: event is LIVE, viewer is not blocked, spendable plus promo credits cover the prepay window, and the number of ACTIVE participants is below capacity (500). The capacity check counts ACTIVE rows under a lock on the event row, so concurrent joins cannot exceed the limit.
- The viewer receives a short playback token (2 minutes). The client calls the heartbeat endpoint about every 30 seconds and receives a refreshed token. Missing heartbeats therefore end access within about 2 minutes even if the provider is slow to react.

### 10.4 Metering algorithm

Billing is per started minute at the event's `pricePerMinute` (P). The prepay window W is configuration (proposed 5 minutes).

1. **Join:** hold `W x P` credits (promo first) into USER\_HELD; create the LIVE\_EVENT order; create the `SessionParticipant` row; schedule `METER_TICK` for the join time.
2. **Each tick** (minute index i = floor((now - joinedAt) / 60 s)): if the participant is ACTIVE and the last heartbeat is within 90 seconds, post `meter:{participantId}:{i}`: P credits from USER\_HELD to CREATOR\_PENDING (net) and PLATFORM\_FEE (fee), creating an EarningLot. Schedule the next tick.
3. **Replenish:** if held credits drop below P, try to hold up to W more minutes from spendable and promo credits. If that fails, revoke playback through `LiveAdapter.revoke`, set the participant REVOKED and the order REVOKED\_NO\_FUNDS.
4. **Leave, heartbeat timeout or event end:** mark the participant ENDED and refund any remaining held credits with `refund:{orderId}:{n}`.
5. **Reconciliation:** after the session, a job compares `LiveAdapter.getUsage` (or `CallAdapter.getUsage`) with billed minutes. Differences above a configured tolerance are recorded as exceptions for admin review; they never trigger automatic extra charges.

Every step is idempotent through its ledger key, so a repeated or late tick cannot double-bill.

### 10.5 Notify Me and live alerts

Subscribing inserts a `NotifyMe` row and schedules `EVENT_REMINDER`. When the event goes LIVE an outbox event creates in-app items and push notifications for subscribers. Opening the destination re-runs the access and eligibility checks.

## 11. Discovery, activity and referrals

Schema additions to Section 3: `CreatorProfile.categories[]` (used by recommendations), `Payment.fingerprint` (provider payment-method fingerprint, used for referral abuse checks), `UserFeedState(userId, lastSeenAt)`.

### 11.1 Search and browse

PostgreSQL full-text search over creator handle, bio and about, ranked by `ts_rank` with a small boost for follower count. Results exclude suspended creators and creators who blocked the viewer. Category and listing-type filters are plain indexed predicates.

### 11.2 Nearby

A visitor supplies a city and region, either by choosing from a list or by coarse device location converted to a city on the device. The server stores only the chosen city and region. Query shape:

```sql
SELECT c.* FROM "CreatorProfile" c
WHERE c.status = 'ACTIVE' AND c."nearbyOptIn" AND c."nearbyRegion" = $region
ORDER BY (c."nearbyCity" = $city) DESC, c."lastActiveAt" DESC
LIMIT 30 OFFSET $cursor;
```

Creator city and region are chosen by the creator; precise coordinates are never collected or stored.

### 11.3 For You

Candidates are active creators the user does not follow, has not blocked and has not marked NOT\_INTERESTED. Score = `w1 x interestOverlap + w2 x categoryAffinityToFollowed + w3 x sameCity + w4 x recentPopularity` with configurable weights; popularity is bounded so large creators do not dominate. Signals are limited to the SRS list (interests, follows, views and likes, dismiss feedback, opted-in city). The "Why this?" text is generated from the highest scoring component. If `personalizationOn` is false, the list falls back to recent popularity and newest creators. A reset deletes `RecommendationFeedback` and stored interest signals.

### 11.4 Activity feed

Read-time query over followed creators' published posts, events and listings ordered by time with cursor pagination. Unread count is the number of items newer than `UserFeedState.lastSeenAt`, capped for display. Each item carries only preview-safe data; opening it calls the normal access endpoints. A hybrid fan-out can replace this if latency requires it (HLD Section 12).

### 11.5 Referrals

1. Each user has one `ReferralCode`. A new user may apply a code once at or shortly after registration, creating a Referral in PENDING (unique per referee; a user cannot refer themselves).
2. The referee's first successful payment at or above the configured minimum marks the Referral QUALIFIED, sets `holdUntil` to 7 days later and schedules `REFERRAL_RELEASE`.
3. At release the job verifies: the payment is not refunded or disputed, the referrer has fewer than 20 rewarded referrals this calendar month, and no other referral reward exists for the same device or payment fingerprint.
4. If all checks pass, two ledger transactions grant promo credits to referrer and referee (Section 4.1) and the Referral becomes REWARDED; otherwise it becomes REJECTED with a reason.

## 12. API surface

All paths are under `/v1`. Auth levels: Anon, User, Creator (active creator profile), Admin role. An asterisk marks endpoints that require an `Idempotency-Key` header. Request and response schemas are generated into the OpenAPI document; only behavior is specified here.

### 12.1 Accounts and verification

| Method and path | Auth | Notes |
| --- | --- | --- |
| POST /auth/register | Anon | Requires 18+ confirmation |
| POST /auth/login, /auth/refresh, /auth/logout | Anon, User | Rotating refresh tokens |
| GET, PATCH /me | User | City, region, interests, personalization |
| POST /me/creator | User | Creates creator profile in PENDING\_VERIFICATION |
| POST /me/verification/{kind}/start | User | Starts age, identity or payout KYC check |

### 12.2 Discovery and social

| Method and path | Auth | Notes |
| --- | --- | --- |
| GET /creators | Anon | Search and browse |
| GET /creators/nearby | User | City and region parameters |
| GET /creators/for-you | User | Includes why text |
| POST /creators/{id}/not-interested | User | Recommendation feedback |
| GET /creators/{handle} | Anon | Profile, membership offer, service listings, preview posts |
| POST, DELETE /creators/{id}/follow | User | Blocked and self-follow rejected |
| POST, DELETE /users/{id}/block | User |  |
| POST /referrals/apply, GET /me/referral | User |  |
| GET /activity | User | Feed with unread count |

### 12.3 Content and media

| Method and path | Auth | Notes |
| --- | --- | --- |
| GET /posts/{id} | Anon, User | Runs access policy; returns allow with signed URLs, or preview |
| GET /creators/{id}/posts | Anon, User | Cursor list with preview-safe items |
| POST /creator/posts, PATCH, DELETE /creator/posts/{id} | Creator |  |
| POST /creator/posts/{id}/publish | Creator | Only when all media READY |
| POST /media/uploads, POST /media/{id}/complete, GET /media/{id}/status | Creator | Section 9 |

### 12.4 Membership, credits and payments

| Method and path | Auth | Notes |
| --- | --- | --- |
| GET /creators/{id}/membership | Anon | Plan and price |
| POST /checkout/membership\* | User | Returns checkout URL |
| POST /memberships/{creatorId}/cancel\*, /resume\* | User |  |
| GET /me/memberships | User |  |
| GET /credits/packs | Anon |  |
| POST /checkout/credits\* | User | Returns checkout URL |
| GET /me/wallet, GET /me/wallet/transactions | User | Spendable, promo and held balances; history |

### 12.5 Services, orders and sessions

| Method and path | Auth | Notes |
| --- | --- | --- |
| GET /creators/{id}/services | Anon | Prices resolved for the caller (follower, member or default) |
| POST /orders\* | User | Messaging purchase or consultation booking; server re-validates price and availability |
| GET /me/orders, GET /orders/{id}, POST /orders/{id}/cancel\* | User, Creator | Participants only |
| POST /requests\*, POST /requests/{id}/quote, /decline, /deliver | User, Creator | Custom request flow |
| POST /requests/{id}/accept\*, /approve\*, /dispute | User | Hold, release, dispute |
| POST /meet-requests\*, /meet-requests/{id}/respond, /feedback, /issue | User, Creator | Flag, region and verification checks |
| GET /conversations, GET and POST /conversations/{id}/messages, POST /chat/token | User, Creator |  |
| POST /bookings/{id}/join | User, Creator | Call token |
| POST /events/{id}/join\*, POST /sessions/{id}/heartbeat, /leave | User | Metered live viewing |
| POST, DELETE /events/{id}/notify-me | User |  |

### 12.6 Creator dashboard

| Method and path | Auth | Notes |
| --- | --- | --- |
| GET, PUT /creator/membership-plan | Creator | Price within platform limits |
| GET, POST, PATCH, DELETE /creator/services | Creator | Listing rules from Section 3.5 |
| PUT /creator/availability | Creator | Slots; overlaps rejected |
| POST /creator/events, POST /creator/events/{id}/start, /end | Creator | Live events |
| GET /creator/orders, /creator/earnings, /creator/payouts | Creator | Earnings by lot and status |
| PUT /creator/settings | Creator | Nearby, meet opt-in, greeting |
| GET /creator/events/{id}/notify-me | Creator | Subscriber information available to creators |

### 12.6a Safety and notifications

| Method and path | Auth | Notes |
| --- | --- | --- |
| POST /reports | User | Category, target, details |
| POST /appeals | User | One per action |
| GET /notifications, POST /notifications/read, POST /push-tokens | User |  |

### 12.7 Admin API (`/admin/v1`, admin session)

| Method and path | Roles | Notes |
| --- | --- | --- |
| GET /accounts, GET /accounts/{id} | All admin roles | Sensitive fields limited by role |
| POST /accounts/{id}/suspend, /reinstate | MODERATOR, SUPER\_ADMIN | Audited |
| GET /reports, POST /reports/{id}/action | MODERATOR, SUPER\_ADMIN |  |
| GET /appeals, POST /appeals/{id}/decide | MODERATOR, SUPER\_ADMIN |  |
| GET /payments, GET /ledger/accounts/{id} | FINANCE, SUPER\_ADMIN |  |
| POST /ledger/adjustments\* | FINANCE, SUPER\_ADMIN | Reason required |
| GET /disputes, POST /disputes/{id}/evidence | FINANCE, SUPER\_ADMIN | Chargebacks |
| GET /orders?status=DISPUTED, POST /orders/{id}/resolve\* | FINANCE, SUPER\_ADMIN | Release or refund |
| GET /audit-log | SUPER\_ADMIN, FINANCE |  |
| GET, PUT /flags | SUPER\_ADMIN | Per-region flags such as offline meetings |
| CRUD /admins | SUPER\_ADMIN |  |

Providers call `POST /webhooks/{provider}` (Section 7.2).

### 12.8 Errors

| Code | Meaning |
| --- | --- |
| UNAUTHENTICATED, FORBIDDEN | Missing or insufficient authentication or permission |
| NOT\_ENTITLED | Membership required; response carries preview information |
| VALIDATION\_FAILED | Input invalid; field errors listed |
| INSUFFICIENT\_CREDITS | Balance does not cover the hold or prepay |
| INVALID\_STATE | State machine rejected the transition |
| IDEMPOTENCY\_CONFLICT | Same key used with a different request |
| RATE\_LIMITED | Retry-After header supplied |
| REGION\_DISABLED | Feature flag off for the region |
| VERIFICATION\_REQUIRED | Age, identity or KYC step incomplete |
| BLOCKED | A block exists between the parties |

## 13. Notifications

Every notification is an in-app `Notification` row first; push is a supplementary delivery created by the outbox relay. Push payloads contain no protected content, only a title and a deep link. Opening a deep link goes through the normal endpoint and policy checks.

| Trigger | In-app | Push |
| --- | --- | --- |
| New post from a followed creator | Yes | Optional (user setting) |
| Event reminder and creator went live | Yes | Yes |
| Membership renewal failed, grace started, expired | Yes | Yes |
| Order events (quote received, delivered, dispute update, refund) | Yes | Yes |
| Moderation action on your content or account, appeal outcome | Yes | Yes |
| Creator greeting | Message thread | Optional |

## 14. Observability, configuration and testing

### 14.1 Metrics and alerts

| Signal | Alert (proposed) |
| --- | --- |
| Ledger reconciliation mismatch | Critical, pause payouts |
| Webhook backlog age | Over 5 minutes |
| Outbox lag | Over 1 minute |
| Jobs in DEAD state | Any |
| Entitlement grant latency after payment confirmation | p95 over 30 seconds |
| API read p95 | Over 500 ms for 5 minutes |
| Dispute rate, refund rate | Over provider or internal thresholds |
| Metering discrepancy | Over configured tolerance |
| Media processing p95, safety-scan holds | Over target; any hold creates an admin item |
| Admin privileged actions | Reviewed daily; spikes alert |

Traces carry request id, user id and order or payment id. Logs never contain tokens, signed URLs or payment details.

### 14.2 Configuration

| Key | Default (proposed) | Source of the value |
| --- | --- | --- |
| credit\_value\_minor, credit packs | Open | O-03 |
| commission\_bps | about 2000 | D-05, exact value O-03 |
| payout\_min\_credits, payout\_hold\_days | Open, 7 to 14 days | O-03 |
| price\_min, price\_max (membership, services) | Open | O-04 |
| grace\_days | 3 | SRS FR-MEM-05 |
| messaging\_reply\_timeout\_hours | 48 | D-10 |
| approval\_window\_hours | 72 | D-10 |
| quote\_validity\_days | 7 | Proposed |
| consult\_cancel\_cutoff\_hours, noshow\_grace\_minutes | 24, 10 | D-10, proposed |
| live\_prepay\_minutes, live\_capacity, live\_max\_minutes | 5, 500, 120 | Proposed, D-15 |
| signed\_url\_ttl\_seconds | 300 | Proposed |
| referral\_hold\_days, referral\_cap\_per\_month | 7, 20 | D-13 |
| recommendation weights w1 to w4 | Tuned after launch | Proposed |

### 14.3 Testing strategy

- **Domain tests:** every state machine and posting rule; property tests assert that each ledger transaction sums to zero and that no sequence of events makes a protected balance negative.
- **Integration tests on a real PostgreSQL:** concurrent holds on one account, webhook replay and out-of-order delivery, double job execution, outbox crash recovery, scheduler stuck-lock recovery.
- **Security tests:** requesting a members-only asset without entitlement, with a replayed signed URL after expiry, with a revoked entitlement, and through notification deep links; admin endpoint access by wrong role.
- **Adapter contract tests:** one suite per adapter interface that every vendor implementation must pass; fakes used in CI.
- **Load tests:** 1,000 concurrent users on browse, post access and checkout creation; 500-viewer live join and metering ticks.
- **Reconciliation drills:** inject a ledger mismatch and a missed webhook in staging and confirm detection.

## 15. Build order

| Milestone | Scope | Exit criteria |
| --- | --- | --- |
| M0 Foundation | Monorepo, CI, Postgres migrations, outbox, scheduler, idempotency middleware, adapter interfaces with fakes, observability baseline | Jobs survive worker restarts; replayed requests are idempotent |
| M1 Identity and creators | Registration, 18+ confirmation, sessions, creator onboarding and verification, admin auth with MFA | Creator can complete onboarding; admin sign-in works |
| M2 Content and media | Upload, pipeline, previews, posts, signed delivery, access policy | No entitlement means no original or rendition |
| M3 Money | Ledger, credit packs, checkout, webhook pipeline, subscriptions, entitlements, chargebacks, payouts | Duplicate callbacks create no duplicate rows; reconciliation passes |
| M4 Wave 1 services and safety | Paid messaging, custom requests, discovery basics, follow, report and block, admin dashboard, audit | Wave 1 acceptance criteria in SRS Section 10 |
| M5 Wave 2 | Consultations, live events, metering, Notify Me, reminders | 500-viewer load test and metering reconciliation pass |
| M6 Other P1 | Nearby, For You, activity feed, greetings, referrals, mobile Creator mode | Recommendation controls and referral abuse checks verified |
| M7 Wave 3 gate | Offline meetings behind per-region flag | Legal, verification and safety staffing gate signed off |

## 16. Open LLD items and traceability

### 16.1 Open items

- Values still needed from product: credit value and packs, commission, payout threshold and hold period, price bounds, referral minimum purchase, quote validity, live prepay window (O-03, O-04).
- Provider choices that fix adapter implementations: payments and payouts, verification, chat, calls, live, push, safety scan (O-02, O-05, O-09) and the recurring billing ownership choice AD-03, which decides whether `RENEWAL_CHARGE` exists.
- Approval of the admin permission matrix (O-06) and data retention periods (O-07).
- Meeting fee and refund terms (O-08) before the MEET state machine is finalized.
- Final rendition ladder and transcoding vendor for video.

### 16.2 Traceability

| SRS area | LLD sections |
| --- | --- |
| Accounts, roles (6.1) | 3.1, 8, 12.1 |
| Discovery (6.2) | 11, 12.2 |
| Memberships, content, media (6.3) | 3.2, 3.3, 5.1, 8.2, 9, 12.3, 12.4 |
| Creator dashboard and services (6.4) | 3.5, 5.2, 10, 12.5, 12.6 |
| Activity and notifications (6.5) | 11.4, 13 |
| Credits, payments, referrals, requests (6.6, 6.7) | 3.4, 4, 5.2, 7, 11.5 |
| Offline meetings and safety (6.8) | 5.2, 12.5, 14, 15 |
| Moderation and admin (6.9) | 3.6, 5.3, 8.3, 12.7 |
| Nonfunctional requirements (8) | 6, 7.2, 8, 9.3, 14 |
| Business rules (9) | 4, 5, 8 |
