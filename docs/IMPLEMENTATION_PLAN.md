# Implementation Plan

## M2 public text post

**Status: PASS locally for the smallest public text-only slice.** Requirements: SRS FR-MEM-04 (public text portion) and LLD §§3.3, 8.2, 12.3.

`POST /v1/creator/posts` requires an authenticated active creator and publishes a trimmed, non-empty text post with `PUBLIC` access. `GET /v1/posts/{postId}` exposes only published public text posts. The Post and OutboxEvent writes use one PostgreSQL transaction. No migration or provider decision was needed.

Verified with 37/37 API integration tests, 8/8 API unit tests, API/API-types typechecks, API lint/build and formatting. Member-only access, entitlements, media upload/processing, and signed delivery remain deferred until their existing dependencies and decisions are resolved.

## Project structure and architecture stabilization (2026-12-22)

**Status: PASS locally for the structural refactor.** The current M1 auth behavior is preserved. No product features, API contracts, schema, migrations, or dependencies changed. See `docs/architecture/PROJECT_STRUCTURE.md` for the actual final structure and rules.

**Completed:** API auth module and infrastructure separation; worker runtime/types/telemetry/handler organization; web auth route/view/session hook/API organization; mobile Expo route/API/hook/screen/SecureStore organization; ESLint dependency restrictions; import-cycle check integrated into root lint; API and worker Vitest config excludes generated `dist`; colocated feature/runtime integration tests; updated `Agents.md` and architecture guide.

**Verification:** typecheck, lint, format, unit tests (32), API HTTP integrations (23/23), worker integrations (11/11), and root build passed locally. `pnpm test:int` was intentionally not run because the root command includes the Testcontainers ledger suite prohibited by this task; its before-M3 deferral remains unchanged. No hosted CI result is claimed.

**Exact changed areas:** `Agents.md`, `eslint.config.js`, root `package.json`, API module/infrastructure/common paths and Vitest config/package script, worker runtime/handler/telemetry paths and Vitest config/package script, web app/auth feature paths, mobile route/auth feature paths and lint script, `scripts/check-architecture.mjs`, `docs/architecture/PROJECT_STRUCTURE.md`, and this plan/status. Existing user changes in `apps/mobile/tsconfig.json` and untracked `apps/mobile/.expo/` were preserved; only Prettier formatting was applied to the tsconfig without restoring the removed include entry.

**Current M1 slice state:** authenticated creator onboarding is now documented as implemented in the section below. This structural-refactor checkpoint is historical; keep creator profile state `PENDING_VERIFICATION` until approved verification requirements allow activation.

## M1 authenticated creator onboarding

**Status:** pending application and web flow implemented and locally verified; verification and full M1 creator capability remain incomplete. Covers the application/status boundary in SRS FR-ACC-05, the collected profile-data portion of FR-ACC-06, and initial status independence from FR-ACC-09; LLD §§3.1, 8.1, 8.4 and 12.1.

| Acceptance criterion                                                                                           | Result                                                                                                       |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Authenticated user can submit an application with required `handle`, `bio`, `about`, and nonempty `categories` | Implemented; API integration verified                                                                        |
| Ownership is session-derived; duplicate owner profile or handle is rejected with 409                           | Implemented; API integration verified                                                                        |
| User can retrieve actual application status                                                                    | Implemented by `GET /v1/me/creator`; API integration verified                                                |
| Initial creator status and payout-KYC state are server-controlled; User status remains independent             | Implemented as `PENDING_VERIFICATION` and `NOT_STARTED`; API integration verified                            |
| Paid-feature eligibility policy requires active user/profile plus verified identity and payout KYC             | Implemented in `packages/domain` and unit-tested; no paid publishing or payout handler currently consumes it |
| Web onboarding experience uses the real API and shared contracts                                               | Implemented at `/creator/onboarding`; web tests and mocked browser interaction passed                        |
| Persistence changes                                                                                            | None; existing CreatorProfile uniqueness is used                                                             |

**Verification:** workspace unit suite 52 passed; auth and creator API integration suites 15 passed against configured PostgreSQL/Redis; API, domain, API-types and web typechecks passed; lint, architecture and formatting passed. API/domain and web builds passed in their respective implementation phases. Focused security review found no vulnerabilities.

**Known gate:** `pnpm openapi:gate` still fails to start its recursive `pnpm exec` in `apps/api` (`ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL`); no generated temporary file remained. No migration, Testcontainers, reset, `TRUNCATE`, or `test:constraints` run occurred.

**Boundaries:** OD-01, OD-04 and OD-15 remain open. No identity/age/KYC provider, approval workflow, admin permission matrix, mobile onboarding, profile Grid/Wishlist management, or payment/payout processing was added. The web flow records a pending application only; verification and activation remain gated.

## M1 first vertical slice — registration and authentication

**Status:** implemented locally. This is a historical M1 checkpoint; creator onboarding is now recorded as a separate completed local slice below. Requirements covered: SRS FR-ACC-01/02/04; LLD §§3, 8.1, 8.4, 12.1.

**Acceptance criteria and outcome**

| Criterion                                                                                                 | Result                                                                                               |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Registration persists a local account, hashes passwords with Argon2id, enforces input and 18+ declaration | Implemented; HTTP integration verified                                                               |
| Login applies constant-response invalid-credential behavior and account status checks                     | Implemented; HTTP integration verified                                                               |
| 15-minute access token, 30-day hashed rotating refresh token, reuse detection and session revocation      | Implemented; normal and concurrent rotation/reuse HTTP scenarios passed                              |
| Logout invalidates protected access and refresh                                                           | Implemented; HTTP integration verified                                                               |
| Protected current-user endpoint uses signed server identity and ignores client role/user claims           | Implemented; HTTP integration verified                                                               |
| Registration/sign-in/session restore/logout UI in web and mobile                                          | Implemented and connected to API; web uses tab session storage and mobile uses Expo SecureStore      |
| Schema migration on authorized project PostgreSQL                                                         | Applied: `20261222000000_m1_auth_sessions`; no separate DB or reset                                  |
| Relevant tests                                                                                            | API HTTP integrations 23/23; web 3; API config/redaction 3; API types 2. Mobile has no Vitest files. |

**Security and implementation notes:** backend validation is authoritative; account existence is reported as a registration conflict, while unknown and incorrect login credentials share the same 401 response. Refresh secrets are not stored in plaintext. User status and session revocation are checked from PostgreSQL on protected requests. Redis rate limits use the LLD 10/minute threshold. `AUTH_ACCESS_TOKEN_SECRET` is mandatory (32+ bytes). CORS defaults to the local web origin and can be configured for deployment.

**Known boundaries:** no external identity/age provider, age verification, email verification, creator onboarding, or admin auth/MFA was added. OD-04 remains open for provider selection; the 18+ form is a declaration only. Hosted CI/cloud checks were not run.

**Later M1 work (historical next-step statement):** verification and activation may proceed only after the relevant legal/provider decisions; separate admin authentication/MFA requires the approved OD-15 permission matrix. Creator onboarding is now implemented at the pending-application boundary above.

## M0 closure follow-up (2026-12-21)

HTTP idempotency, API/worker metrics, and the project schema migrations are implemented. The initially empty project database received the three checked-in migrations via `pnpm db:deploy`. 24 project-service integration tests passed (API 12, worker 11, rollback-only project ledger concurrency 1) against project PostgreSQL/Redis. Root unit (35), typecheck, lint, format and build passed. M0 is **COMPLETED — OWNER-APPROVED DEFERRALS**. The project owner authorized M1 progression, including acceptance of the incomplete Engineering Standards §9.2 item 13 first alerts (webhook backlog, outbox lag, `DEAD` jobs, ledger mismatch) as a known post-M0 operational follow-up. This does not claim those alerts are implemented or verified.

### Owner-Approved M0 Deferrals and Exceptions

| Item                                                                                                                                          | Classification                               | Future checkpoint                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Five-test Testcontainers ledger constraints suite                                                                                             | **DEFERRED — BEFORE M3**                     | Not run; preserve suite and concurrent-post test. Execute before M3 (Money).                                                                                                            |
| Two moderate `minimatch` advisories (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`; Expo 58 → `@expo/fingerprint@0.22.0` → `minimatch@10.2.6`) | **ACCEPTED TEMPORARY RISK — BEFORE RELEASE** | Reassess before public production release; no incompatible override or dependency change.                                                                                               |
| 96 Gitleaks findings under ignored `.pnpm-store/v11/files`                                                                                    | **ACCEPTED SCANNING-SCOPE EXCLUSION**        | No values disclosed and no individual findings claimed cleared. Retain passing tracked/unignored source and Git-history results; routine source scans exclude ignored dependency cache. |
| Hosted GitHub Actions CI                                                                                                                      | **NOT VERIFIED; DEFERRED — BEFORE MERGE**    | No push, PR, or workflow triggered. Complete before merge/release.                                                                                                                      |
| Existing test-only `LedgerTransaction` with key `test:constraints`                                                                            | **ACKNOWLEDGED — NO ACTION**                 | No entries or balance impact; preserve it under the ledger runbook.                                                                                                                     |

These are owner-approved M0 policy exceptions, not passed checks and not amendments to SRS, HLD, LLD, or Engineering Standards.

### Owner-accepted post-M0 follow-up

Engineering Standards §9.2 item 13 first alerts are incomplete: the repository has runbooks and basic metrics, but no alert-rule configuration; webhook backlog age, outbox lag, and ledger mismatch signals are absent, and the `DEAD` counter is not connected to an alert. The owner accepted this gap as an M0 closure exception. Implement and verify these alerts with links to their runbooks before production operations depend on them. This follow-up does not block M1. The other owner-approved checkpoints remain as listed above.

Metrics endpoints and idempotency implementation/evidence are detailed in `IMPLEMENTATION_STATUS.md`. Production auth/business handler registration remains gated by open provider decisions in `OPEN_DECISIONS.md`.

## Historical M0 closure follow-up (2026-12-18; superseded by owner-approved policy above)

Historical statement, superseded by the current closure decision at the top of this plan: M0 is **COMPLETED — OWNER-APPROVED DEFERRALS** and M1 is authorized. Node.js 26.15.1 and pnpm 12.30.1 are installed; frozen install, typecheck, lint, formatting, the defined unit and integration test suites, build, Expo compatibility check, Prisma validation/migration/drift, OpenAPI parity, MinIO source build and authenticated S3 health checks passed locally. The worker shutdown path was fixed so the physical restart integration test passes.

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

**Historical next task (superseded):** the outbox and scheduled-job handler work was subsequently implemented and verified; hosted CI is deferred before merge under the owner-approved policy above.

## Historical stack modernization follow-up gate (2026-12-18; superseded by owner-approved policy above)

The M0 code and technology modernization are implemented in the existing repository. Typecheck, lint, format, unit/integration suites, build, Prisma validation/deploy/drift, Expo compatibility and platform exports passed on local Node 22.23.5 with pnpm 12.30.1. M0 remains **open** because the configured Node 26.13.0 runtime has not been locally verified, the production audit has two moderate Expo-transitive `minimatch` findings, the broad Gitleaks scan was interrupted after 6m17s with 96 untriaged ignored/generated-content findings (tracked/unignored files and Git history passed), the combined Compose service startup hit host port 6379 conflict, and the Go 1.27.5 MinIO source build and hosted CI remain unverified.

**Historical next task (superseded):** later local verification used Node 26.15.1 and the owner approved the listed security and hosted-CI exceptions. See the current remaining mandatory M0 task above.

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
- Separate AdminUser/AdminSession authentication, TOTP MFA and a cookie-session guard; deployment ingress and initial administrator provisioning remain operational setup.
- Public-object and private-object access boundaries.
- Admin permission-specific guards remain deferred until OD-15 is approved.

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
