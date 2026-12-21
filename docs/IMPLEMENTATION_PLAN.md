# Implementation Plan

## M0 closure follow-up (2026-12-21)

The worker runtime now has injected handler dispatch, lease-based claims, persisted retry/dead-letter outcomes, and restart/concurrency integration coverage. Root local typecheck, lint, formatting, unit, integration, and build gates passed in this follow-up. M0 remains **OPEN**: production business handlers are unregistered, LLD 8.5 HTTP idempotency is absent, test utilities and ledger property coverage are incomplete, OTel metrics are absent, and Prisma migration deployment is blocked by a schema-engine failure with no diagnostic. No M1 work or push was performed.

Next execution order:

1. Implement and integration-test LLD 8.5 HTTP idempotency, including 24-hour expiry, replay, conflict, concurrent reservation, failure retry, and key validation.
2. Add shared TestContext/builders/FakeClock and randomized/concurrent PostgreSQL ledger tests.
3. Add vendor-neutral OTel metrics service/export path with bounded labels and API/worker integration tests.
4. Resolve Prisma schema-engine migration verification and rerun migration/drift checks on disposable PostgreSQL.
5. Map/classify ignored pnpm-store Gitleaks matches and recheck current dependency advisories without incompatible overrides.
6. Run the full CI-equivalent gate after remaining fixes; hosted CI remains unverified until an authorized push/run.

Production event handler implementation remains gated on domain services and provider decisions in `OPEN_DECISIONS.md`; unsupported job/outbox types currently dead-letter visibly.

## M0 closure follow-up (2026-12-18)

The latest local verification is recorded in `IMPLEMENTATION_STATUS.md`. M0 is **PARTIALLY COMPLETE** and M1 remains paused. Node.js 26.15.1 and pnpm 12.30.1 are installed; frozen install, typecheck, lint, formatting, the defined unit and integration test suites, build, Expo compatibility check, Prisma validation/migration/drift, OpenAPI parity, MinIO source build and authenticated S3 health checks passed locally. The worker shutdown path was fixed so the physical restart integration test passes.

Historical modernization results below remain as historical evidence. They must not be used as current verification where they conflict with the closure record.

### Ordered M0 closure work

1. Implement outbox handler dispatch and scheduled-job handler execution with retry and idempotency semantics. Add an integration test that proves actual in-flight work survives a worker restart against disposable PostgreSQL.
2. Implement the missing LLD 8.5 HTTP idempotency middleware, 24-hour response replay semantics and HTTP replay integration tests using disposable PostgreSQL.
3. Add the shared adapter contract suite, reusable TestContext/builders/fake clock, ledger property and concurrent-hold tests, and vendor-neutral OpenTelemetry metrics baseline; verify runtime behavior.
4. Complete attribution and triage of the 96 broad-scan Gitleaks matches, all located under ignored `.pnpm-store/v11/files`; publish no matched values.
5. Keep both moderate Expo-transitive `minimatch` advisories visible until a compatible patched Expo dependency is available; do not force a major override.
6. Identify the port 6379 listener without stopping it, or validate Compose Redis via a temporary host-port override after the listener is understood.
7. Resolve the Node 26 / Prisma 7.10.1 support mismatch using supported, lockfile-verified versions.
8. After code review and authorization to publish, run all CI gates on the exact reviewed commit. The latest remote run on `6ea251b91c418f235c47608016128ca7ec57c03c` failed at formatting and did not execute later gates; it is not evidence for the current uncommitted tree.

**Immediate next task:** complete item 1 (outbox and scheduled-job handler dispatch with real restart recovery), then continue this ordered list. Do not begin M1 until every mandatory M0 gate has PASS evidence and hosted CI is green.

## Stack modernization follow-up gate (2026-12-18)

The M0 code and technology modernization are implemented in the existing repository. Typecheck, lint, format, unit/integration suites, build, Prisma validation/deploy/drift, Expo compatibility and platform exports passed on local Node 22.23.5 with pnpm 12.30.1. M0 remains **open** because the configured Node 26.13.0 runtime has not been locally verified, the production audit has two moderate Expo-transitive `minimatch` findings, the broad Gitleaks scan was interrupted after 6m17s with 96 untriaged ignored/generated-content findings (tracked/unignored files and Git history passed), the combined Compose service startup hit host port 6379 conflict, and the Go 1.27.5 MinIO source build and hosted CI remain unverified.

**Immediate next task:** run the final verification set on Node 26.13.0; resolve or formally accept the transitive audit findings without unsafe overrides; triage the ignored/generated-content scanner findings; start Compose services on free ports; and build the pinned MinIO source with Go 1.27.5. Then rerun all checks and reassess the M0 exit criteria. Keep M1 paused until these gates are closed.

**Basis:** SRS v1.0, HLD v1.0, LLD v1.0, Engineering Standards v1.0  
**Scope:** Ordered implementation milestones only. This is not approval to implement until the Project reviews this analysis.

## 1. Non-negotiable sequence

1. Resolve the launch-blocking open decisions in `docs/OPEN_DECISIONS.md`.
2. Implement M0 foundation and database safety before feature modules.
3. Implement identity and entitlement/data foundations before membership and media.
4. Implement ledger/membership before service holds and live metering.
5. Implement Wave 1 P0 flows before P1 waves.
6. Keep Wave 2 and Wave 3 behind backend feature/region flags.
7. Do not implement P2 one-off unlocks, membership tiers/trials or wishlist gifting.

## 2. M0 - Foundation

**LLD:** Section 15 M0; Engineering Sections 2-9  
**Goal:** Establish the monorepo, database, worker primitives and verification tooling.

Concrete work:

- `apps/api`, `apps/worker`, `apps/mobile`, `apps/web`, and the five documented `packages/*` areas.
- pnpm workspaces, Node/pinned versions, strict TypeScript, ESLint boundaries, Prettier and CI.
- PostgreSQL, Redis and local object store setup.
- Initial Prisma migration containing `schema.prisma` and `constraints.sql`.
- `Clock`, configuration validation, stable `DomainError`, problem+json filter.
- Pino/redaction/request context/OpenTelemetry baseline and required metrics.
- Outbox relay, PostgreSQL scheduled-job sweeper, idempotency middleware.
- Adapter interfaces and fakes; contract test suites.
- Testcontainers test harness and fake-clock capability.
- Runbooks for webhook backlog, outbox lag, DEAD jobs and ledger mismatch.

**Open decisions:** OD-05, OD-06 and optional OD-30.  
**Exit:** Worker restart recovery works; replayed requests and jobs remain idempotent.

## 3. M1 - Identity and creators

**Source:** SRS FR-ACC-01 to FR-ACC-10; LLD 3.1, 8, 12.1  
**Goal:** Authentication, creator capability and separate admin identity.

Concrete work:

- Anonymous browse, register 18+, login, refresh/logout, profile, creator onboarding and verification starts.
- Independent User and CreatorProfile status handling.
- Separate AdminUser/AdminSession, TOTP MFA and separate ingress guard.
- Public-object and private-object access boundaries.
- Initial admin permission guard based on approved OD-15 matrix.

**Open decisions:** OD-01, OD-04, OD-15.  
**Exit:** Creator onboarding reaches the verification boundary and admin sign-in works.

## 4. M2 - Content and media

**Source:** SRS FR-MEM-03 to FR-MEM-09; LLD 3.3, 8.2, 9, 12.3  
**Goal:** Publish text/photo/video with entitlement-safe delivery.

Concrete work:

- Post and media models, direct upload grants, validation and processing jobs.
- 10 MB photo, 10-minute/500 MB video and 10-media-item limits.
- Safety scan stage behind a region flag.
- Blurred previews and generated delivery variants.
- Entitlement access policy and short-lived signed delivery URLs.
- Processing-state reporting and retry guidance.

**Open decisions:** OD-14, OD-17, OD-21.  
**Exit:** Members-only originals/renditions are inaccessible without entitlement, including replay and revoked-entitlement cases.

## 5. M3 - Money

**Source:** SRS FR-PAY-01 to FR-PAY-05, FR-MEM-01/02/05, FR-MEM-10; LLD 3.2/3.4/4/5.1/7  
**Goal:** Implement the authoritative ledger and membership state machines.

Concrete work:

- Ledger account model and transaction constraints.
- Credit packs, top-ups and fixed credit conversion.
- Membership checkout and verified webhook pipeline.
- Subscription states, grace, cancellation, period-end expiry and entitlement writes.
- Refund and chargeback reversal, payout lots and payouts.
- Nightly/daily reconciliation and payout pause on mismatch.

**Open decisions:** OD-02, OD-03, OD-07, OD-08, OD-09, OD-10.  
**Exit:** Replay/out-of-order webhooks do not duplicate grants or entries; reconciliation and balance invariants pass.

## 6. M4 - Wave 1 services and safety

**Source:** SRS acceptance Section 10 and FR-CRT-01/03/04, FR-ACT-04, FR-PAY-06/07, FR-MOD-01 onward, FR-ADM-01 onward  
**Goal:** Complete core P0 user and service flows.

Concrete work:

- Follow, block, public/search/browse and public previews.
- Paid community messaging and 48-hour timeout.
- Custom request quote/decline/accept/delivery/approval/dispute/refund.
- Creator membership plan, profile, posts, services and earnings dashboards.
- Report/block, moderation queue, appeals and separate admin audit.
- Creator and admin dashboard API integration.

**Open decisions:** OD-10, OD-15, OD-16.  
**Exit:** The SRS Section 10 Wave 1 acceptance criteria pass.

## 7. M5 - Wave 2

**Source:** SRS FR-CRT-05/06/09, FR-ACT-05; LLD 5.2, 10, 12.5  
**Goal:** Scheduled calls and live events with authoritative metering.

Concrete work:

- Consultation slots 15/30/60, audio/video join tokens and no-show paths.
- Live-event schedule, Notify Me, reminders and live alerts.
- 500-viewer capacity, 2-hour limit and prepay/metering/replenishment/refund.
- Usage reconciliation with provider adapters.

**Open decisions:** OD-04, OD-13.  
**Exit:** 500-viewer load test and metering reconciliation pass.

## 8. M6 - Other P1

**Source:** SRS FR-VIS-03 to FR-VIS-09, FR-ACT-01/02/03, FR-CRT-07/08, FR-PAY-08/09, FR-CRT-02  
**Goal:** Personalized launch features behind P1 flags.

Concrete work:

- Nearby, recommendations and the four personalization controls.
- Activity feed and unread state.
- Automated greetings.
- Referral qualification, hold, cap and abuse checks.
- Mobile Creator mode quick actions.

**Open decisions:** OD-11, OD-29.  
**Exit:** Recommendation controls and referral duplicate/self/fingerprint abuse checks pass.

## 9. M7 - Wave 3 gated

**Source:** SRS FR-SAFE-01 to FR-SAFE-08; LLD 5.2/12.5  
**Goal:** Offline meetings after all launch gates are signed.

Concrete work:

- Region flag and creator opt-in.
- Both-party identity verification.
- Fee/refund terms, public-place and emergency/report guidance.
- Accept/counter/decline logistics thread and issue feedback.
- Meet hold, complete, refund and admin dispute paths.
- Operational safety staffing/escalation runbooks.

**Open decisions:** OD-01, OD-04, OD-18, OD-19, OD-20.  
**Exit:** Regional legal/verification/safety/staffing gate is documented and signed before feature enablement.

## 10. P2 deferred scope

Do not include in the Wave 1-3 milestone implementation:

- One-off paid post unlocks.
- Membership tiers and free trials.
- Wishlist gifting and fulfilment.

## 11. Cross-cutting quality gates

- Real PostgreSQL integration tests for ledger, outbox, scheduler and webhook replay.
- State-machine coverage for every valid transition and invalid pair.
- Access/security tests for entitlement, replayed signed URLs, blocked users and wrong admin roles.
- Adapter contract tests with fakes.
- Full CI gates from Engineering Section 5.4.
- Coverage thresholds from Engineering Section 6.7.
- Documentation and runbooks updated with behavior changes.
