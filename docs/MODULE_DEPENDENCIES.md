# Module Dependencies

**Source baseline:** HLD Sections 6-12; LLD Sections 2-16; Engineering Standards Sections 2-9  
**Status:** Dependency model. Ordering reflects the documented M0-M7 build sequence and is not a feature-completion claim; current code structure and verification evidence are recorded in `architecture/PROJECT_STRUCTURE.md` and `IMPLEMENTATION_STATUS.md`.

## Architecture layers

```text
Apps: mobile, creator web, admin web
                    |
                    v
API controllers -> services -> repositories -> Prisma/PostgreSQL
                    |
                    +-> domain (pure state machines and posting rules)
                    +-> adapters (payment, verification, chat, call, live, push, safety)
                    +-> worker (outbox relay, scheduled jobs, media processing)
```

## Module ownership and write boundaries

| Module                     | Owns / writes                                                                                                | Depends on                                                                   | Must not write directly                                       | Source                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------- |
| Identity and access        | User, AuthIdentity, RefreshToken; provider verification and admin workflows remain future                    | Session authentication; approved verification adapter when selected          | Other module tables                                           | LLD 3.1, 8, 12.1; HLD 6.2 |
| Creator onboarding         | CreatorProfile application/status                                                                            | Authenticated user identity; shared API contracts                            | User/auth state or verification/payment tables                | SRS FR-ACC-05; LLD 3.1    |
| Membership and entitlement | MembershipPlan, Subscription, Entitlement                                                                    | Ledger for membership postings, payment adapter for checkout/events          | LedgerEntry directly                                          | LLD 3.2, 5.1, 7           |
| Content and media          | Post, PostMedia, MediaAsset                                                                                  | Entitlement access policy, private object storage, safety/variant processing | Ledger or subscription tables                                 | LLD 3.3, 8.2, 9           |
| Ledger and payments        | LedgerAccount, LedgerTransaction, LedgerEntry, Payment, Dispute, EarningLot, CreatorDebt, Payout, CreditPack | Clock, payment/payout/dispute adapters, domain posting rules                 | Account state changes outside a transaction                   | LLD 3.4, 4, 7             |
| Services and orders        | ServiceListing, AvailabilitySlot, Booking, Order, CustomRequest, MeetRequest, LiveEvent                      | Ledger holds/releases, Identity verification, FlagService, service adapters  | LedgerEntry directly                                          | LLD 3.5, 5.2, 10, 12.5    |
| Session metering           | SessionParticipant, metering ledger movements                                                                | Live/call adapter usage, held credits, order/live-event state                | Billing outside the metering idempotency key                  | LLD 10                    |
| Discovery and social       | Follow, Block, RecommendationFeedback, feeds, nearby/search/referrals                                        | Identity status, CreatorProfile, entitlements only through access checks     | Protected media or order tables                               | LLD 11                    |
| Notifications              | Notification, PushToken, push adapter                                                                        | Outbox relay, access policy on destination, push settings                    | Entitlement or message access state                           | LLD 6.7, 13               |
| Trust and safety           | Report, ModerationAction, Appeal, verification status, FeatureFlag                                           | Identity, content, admin audit, notifications                                | Admin audit or moderation state by direct SQL outside service | LLD 3.6, 5.3, 8.3         |
| Admin and audit            | AdminUser/Session, AuditLog, privileged moderation, dispute and ledger case actions                          | Role guards, ledger/payment/order services                                   | Financial correction without ledger service                   | LLD 8.3, 12.7             |
| Platform infrastructure    | OutboxEvent, ScheduledJob, WebhookEvent, IdempotencyKey                                                      | PostgreSQL only for correctness; Redis disposable                            | None - supports all modules                                   | LLD 6, 7.2                |

## Cross-module dependencies

| Consumer                    | Provider interface dependency                           | Why                                                                                                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Membership                  | Ledger and payment adapters                             | One verified event grants entitlement and posts ledger entries in the same membership transaction.                                                                                                                                  |
| Checkout                    | Payment adapter                                         | Server loads plan/pack and creates provider checkout metadata; provider outcome must come back by webhook.                                                                                                                          |
| Orders and services         | LedgerService                                           | Holds, releases, refunds and metered debits use shared posting rules.                                                                                                                                                               |
| Custom requests             | Conversation and notifications                          | Acceptance creates held order state and order thread; delivery and approval produce notifications.                                                                                                                                  |
| Consultations               | Call adapter and availability                           | Join token requires valid booking and active time window; usage feeds no-show/completion checks.                                                                                                                                    |
| Live events                 | Live adapter and metering                               | Join eligibility, playback token, heartbeats and per-minute debits are coupled.                                                                                                                                                     |
| Meet requests               | Identity verification, region FlagService, chat adapter | Both-party verification and region flag gate request creation/acceptance; acceptance creates logistics thread.                                                                                                                      |
| Media delivery              | Entitlement access policy                               | Signed URLs must be issued only after a current-entitlement check.                                                                                                                                                                  |
| Moderation                  | AuditLog and notification                               | Every privileged action is audited and should notify affected users.                                                                                                                                                                |
| Discovery                   | Activity/Notification and access policy                 | Feed and search expose preview-safe data; opening an item rechecks access.                                                                                                                                                          |
| Payout                      | LedgerService and payout adapter                        | Payout requests and confirmations move payable to clearing to external PSP.                                                                                                                                                         |
| Referrals                   | LedgerService and payment records                       | Qualification and held reward depend on verified first purchase and dispute/refund state.                                                                                                                                           |
| Paid publishing and payouts | Creator eligibility policy in `@creator/domain`         | Future paid-publishing and payout handlers must require active User and CreatorProfile state, verified identity, and verified payout KYC. The policy is unit-tested but no paid-publishing or payout handler currently consumes it. |

## Dependency order

| Sequence |                     Milestone | Prerequisites                                                                      | Enables                                                                                |
| -------- | ----------------------------: | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1        |                 M0 Foundation | Open decisions not required for tooling, but OD-05/OD-06 should be approved        | Every migration, domain test, worker and integration test                              |
| 2        |      M1 Identity and creators | M0; OD-01/OD-04 for verification-dependent capability; OD-15 for admin permissions | Pending creator application implemented; full verification and admin auth remain gated |
| 3        |          M2 Content and media | M1; OD-14 for video variants; OD-17 for scan requirement                           | Public/member post access and media delivery                                           |
| 3        |                      M3 Money | M0/M1; OD-02/OD-03/OD-07/OD-08/OD-09/OD-10                                         | Membership, credit, payout and chargeback flows                                        |
| 4        | M4 Wave 1 services and safety | M1/M2/M3; OD-10/OD-15/OD-16                                                        | Messaging, custom requests, follow/discovery/report/admin                              |
| 5        |                     M5 Wave 2 | M3/M4; OD-04/OD-13                                                                 | Consultations, live events and metering                                                |
| 6        |                   M6 Other P1 | M4 and M3; OD-11/OD-29                                                             | Nearby, For You, feed, greetings, referrals, mobile Creator mode                       |
| 7        |                M7 Wave 3 gate | OD-01/OD-04/OD-18/OD-19/OD-20; M1/M4                                               | Offline meetings only when regional gate is signed off                                 |

## Infrastructure dependencies

1. PostgreSQL is authoritative for all correctness-critical state.
2. Redis may only cache disposable/rate-limit/presence data.
3. Object storage and CDN need private originals, short-lived delivery, preview variants and media processing.
4. The worker pool depends on outbox and scheduled-job tables in PostgreSQL.
5. Provider SDK imports are isolated to `packages/adapters`.
6. API and worker process scale independently from the same codebase.

## Database transaction dependencies

- Identity status and creator capability are read by guards per protected request.
- Membership activation writes Subscription and Entitlement plus ledger and outbox in one transaction.
- Order hold/release writes Order/Booking/CustomRequest/Meet state plus ledger and scheduled jobs in one transaction.
- Live metering writes participant state plus a ledger transaction and outbox/job state under idempotency.
- Admin actions write the target state and AuditLog in the same transaction.
- Cross-module table writes are prohibited; modules call exported service interfaces.

## Open decisions that prevent accurate implementation

- OD-01, OD-02, OD-03, OD-04, OD-05, OD-07, OD-08, OD-09, OD-10, OD-15, OD-18 and OD-20 are prerequisites for one or more milestones.
- Until provider decisions are made, adapter interfaces and fakes may be implemented; real adapters must remain unapproved/unconfigured.
