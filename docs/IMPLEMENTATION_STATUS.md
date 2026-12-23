# Implementation Status

## TECH-OPENAPI-001 — OpenAPI verification (2026-12-23)

**Outcome:** `pnpm openapi:gate` now passes against the current API. The checked-in baseline had fallen behind implemented routes, and some Swagger metadata did not fully describe runtime validation and route parameters.

- **Contract corrections:** Added the implemented root health check, authenticated `GET /v1/me`, `POST /v1/creator/posts`, and public `GET /v1/posts/{postId}` to `docs/openapi.json`. The content detail route now declares its required `postId` path parameter; creator-list `cursor` is typed as a string. Auth and administrator login schemas now document their existing email/password limits, and administrator login documents its existing `Set-Cookie` response header.
- **Gate correction:** OpenAPI objects are compared independent of JSON key order; arrays remain order-sensitive. This avoids failing parity on semantically equivalent object serialization.
- **Files:** `apps/api/src/modules/auth/auth.controller.ts`, `apps/api/src/modules/admin-auth/admin-auth.controller.ts`, `apps/api/src/modules/content/content.controller.ts`, `scripts/openapi-gate.mjs`, `docs/openapi.json`, this status file.
- **API/database impact:** Documentation metadata only; no runtime behavior, endpoint behavior, schema, migration, or database changes.
- **Verification:** `pnpm openapi:gate` **PASS**; `pnpm --filter @creator/api test:int` **PASS, 39/39**; API typecheck and lint **PASS**; targeted Prettier check and `git diff --check` **PASS**. The generated contract contains 13 paths and 15 operations, including the required content path parameter.
- **Remaining issues / open decisions:** None for this task.

## M2 creator content library — public text posts (2026-12-22)

**Outcome:** Implemented the first read-only creator content library slice. The authenticated active creator can view their existing published public text posts, including text preview, publication date, and public/published visibility. This is a slice of SRS FR-MEM-04 and FR-CRT-01, following LLD §§3.3, 8.2, 12.3, and 12.6; it does not complete either broader requirement.

- **API discovery/change:** No creator-owned posts-list API existed. Added authenticated `GET /v1/creator/posts`; it scopes to the signed-in user’s active creator profile and returns only non-deleted `TEXT` posts that are `PUBLISHED` and `PUBLIC`, newest first, in 50-item cursor pages. Invalid cursors return 400; unauthenticated requests receive 401; missing or inactive creator profiles receive 403. Added the listing operation to the OpenAPI snapshot.
- **Web:** Added `/creator/content-library`, connected to the existing browser session and real API. It displays the post text, publication date, and visibility, with loading, empty, error/retry, sign-in, and load-more states. An active creator can navigate to the library from creator onboarding.
- **Files:** `apps/api/src/modules/content/`, `packages/api-types/src/index.ts`, `apps/web/src/features/content-library/`, `apps/web/src/features/auth/auth-shell.tsx`, `apps/web/src/features/creator-onboarding/creator-onboarding-view.tsx`, `apps/web/src/app/creator/content-library/page.tsx`, `apps/web/src/app/layout.tsx`, `docs/openapi.json`.
- **Database:** No schema change or migration. The existing `Post` and `CreatorProfile` records are used; integration tests clean up only uniquely created records.
- **Verification:** Content API integration tests passed 6/6, including owner isolation, visibility filtering, and cursor pagination; content-library UI/API tests passed 5/5; API-types tests passed 10/10. API and web typechecks/lint passed; API and web builds passed; architecture and changed-file formatting checks passed.
- **OpenAPI parity:** The previously failing gate was resolved in TECH-OPENAPI-001 (see entry above); the baseline now includes the implemented content-post operations.
- **Excluded:** Post creation/editing/deletion/scheduling, uploads and media processing, member-only content and entitlements, analytics, fabricated metrics, and unrelated dashboard sections.
- **Open decisions:** None required for this public-text read-only slice. Gated content/media features remain outside scope.

## M2 public text post (2026-12-22)

**Outcome:** One small M2 slice is implemented for SRS FR-MEM-04: an authenticated active creator can publish a non-empty text post as `PUBLIC`, and anonymous visitors can retrieve it. Publishing creates the post and `post.published` transactional outbox record together. Covers LLD §§3.3, 8.2 and 12.3 for this public text-only boundary.

- **Files:** `apps/api/src/modules/content/`, `AppModule`, shared API types and domain stable error codes.
- **API:** `POST /v1/creator/posts` creates and publishes a public text post; `GET /v1/posts/{postId}` retrieves it anonymously.
- **Migration/database:** no schema or migration change; existing `Post` and `OutboxEvent` models are used. Test-created users, profiles and posts were cleaned by exact ID/email.
- **Verification:** API 37/37 integration tests passed against configured PostgreSQL/Redis; API unit 8/8 passed; API and API-types typechecks passed; API lint/build passed; changed source formatting passed.
- **Remaining M2 scope:** member-only posts, entitlement-gated delivery, photo/video upload and processing, media variants, signed URLs and blurred previews remain blocked or deferred by OD-14/OD-17 and FR-MEM-03/M3 entitlements. No provider behavior or membership business logic was inferred.

## M1 admin authentication with TOTP (2026-12-22)

**Outcome:** Admin password + TOTP login now issues a signed, HTTP-only `Secure` cookie backed by the existing `AdminSession`; protected identity checks reload active status from PostgreSQL, and logout revokes the session. A basic Next.js login/MFA and protected admin route are connected to the API. Covers the authentication portion of SRS FR-ACC-10 and LLD §§3.1, 8.1; FR-ADM-01 dashboard functionality and OD-15 permissions are not implemented.

- **Files:** `apps/api/src/modules/admin-auth/`, API module wiring/CORS/config/log redaction/OpenAPI; shared API types; `apps/web/src/features/admin-auth/` and `apps/web/src/app/admin/`; `docs/architecture/PROJECT_STRUCTURE.md`, this status, implementation plan, traceability, and the OpenAPI contract.
- **Migration impact:** none; existing `AdminUser` and `AdminSession` models are used.
- **Verification:** admin API integration 5/5; TOTP, config and cookie-redaction unit tests 6/6; API contract tests 7/7; web auth client tests 3/3. API/web/API-types typechecks, repository lint/architecture checks and API/web/API-types production builds passed. No unrelated database suite or mobile tests were run.
- **Database:** no reset, truncate, Testcontainers, or ledger artifact mutation.
- **Provisioning:** an operator-only interactive CLI now provisions an admin with a prompted password, Argon2id hash, generated TOTP seed encrypted at rest, and one-time authenticator setup output. `Readme.md` documents the distinct `ADMIN_SESSION_SECRET` and `ADMIN_TOTP_ENCRYPTION_KEY` setup. It requires an existing schema role label but does not implement role permissions.
- **Verification:** initial M1 checks passed as recorded above. Follow-up focused admin provisioning/auth integration tests passed 6/6, including Argon2id/encrypted-seed persistence and authenticator URI checks; TOTP tests passed 3/3. API typecheck, repository lint/architecture checks, API production build, formatting, and the provisioner's non-interactive rejection check passed. OpenAPI gate retry failed because its `pnpm --filter @creator/api exec` child reported `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL`; no generated temp file or OpenAPI baseline change resulted.
- **Migration impact/database:** none; the existing `AdminUser` and `AdminSession` models are used. Focused integration tests used the configured non-production database; no reset, truncate, Testcontainers, additional database, or ledger artifact mutation was performed.
- **Remaining limitations:** deployment-level separate admin ingress and approved network controls remain unconfigured. OD-15 remains open, so role-based permissions and admin dashboard functionality are not implemented. OpenAPI generated-document parity remains unverified until the existing gate can run successfully.

## Project structure and architecture stabilization (2026-12-22)

### Outcome

**PASS locally — the existing M1 authentication slice remains compatible and the applications now have explicit feature/runtime boundaries.** No creator onboarding, API contract change, schema change, migration, or dependency upgrade was introduced. The original M0 owner-approved deferrals are unchanged.

### Structural findings and changes

- **Before:** API auth controller, guard, service, token helpers, and repository lived in one `auth.ts`; `AppModule` constructed infrastructure and registered all feature providers. They now live in `modules/auth/` with a public module entry, while shared error handling, idempotency, logging, telemetry, and infrastructure have scoped directories. Auth service no longer imports Prisma; duplicate identity errors are translated in its repository.
- **Before:** worker queue lease/dispatch/retry, worker metrics, webhook intake, and startup concerns were flat in `src/`. Runtime and handler contracts now live in `runtime/`, webhook intake in `handlers/`, and metrics/observability in `telemetry/`. Lease, retry, recovery, and dead-letter behavior remains centralized in `WorkerRuntime`.
- **Before:** web routing, session state, auth networking, and the auth/account view shared a large shell; mobile route code owned network, SecureStore, session flow, and UI. Web now has app router and auth feature view/hook/API files. Expo routes are thin entry points, with mobile auth API, hook, screen, and SecureStore modules separated by responsibility.
- ESLint now restricts controller-to-repository/DB imports, service-to-controller imports, server internals from clients, frontend imports from worker, and provider SDK imports from application code. `pnpm lint` also runs `scripts/check-architecture.mjs`, which checks relative and workspace package imports for cycles.
- API/worker Vitest configs select source tests and exclude generated `dist`; this prevents stale build output from running tests twice. Feature integration tests now live beside the feature/runtime/handler they cover.

### Verification

- `pnpm typecheck`: **PASS** with root `.env` exported for Prisma generation.
- `pnpm lint`: **PASS**, including enforced import restrictions and cycle scan (no cycles across 74 application/package source files).
- `pnpm format`: **PASS** after formatting the preserved user edit in `apps/mobile/tsconfig.json`; its `include` change was preserved. `apps/mobile/.expo/` was left untouched.
- `pnpm test:unit`: **PASS**, 32 tests across API, worker, web, domain, API types, and adapters. Mobile and DB packages report no unit test files.
- API HTTP integration suite: **PASS, 23/23** against the configured project PostgreSQL and Redis.
- Worker integration suite: **PASS, 11/11** against the configured project PostgreSQL and Redis.
- `pnpm build`: **PASS**, including Nest API, worker, web production build, and Android/iOS Expo export.
- The root `pnpm test:int` command was **NOT RUN** because it includes the deferred DB package Testcontainers ledger suite. Per task constraints, Testcontainers were not launched. API and worker integration suites were run directly. Hosted CI remains **NOT VERIFIED**.
- No database records were reset, no migration was applied, and no database schema or API contract changed.

### Remaining architecture debt

- Mobile has no Vitest test files; add feature tests with the next mobile behavior change and retain Expo export/device verification.
- The worker currently has no production business handler registry. Unsupported job types remain visible and safely terminal; add handlers only with their approved feature requirements.
- At the stabilization checkpoint no additional feature modules existed. The creator module was added in the subsequent onboarding slice; apply the documented module entry-point and dependency rules to future modules.

**Historical next-feature statement (superseded):** authenticated creator onboarding was the next M1 slice after stabilization. The pending-application slice is now implemented and recorded below; identity verification and activation remain gated by the open decisions.

## M1 authenticated creator onboarding

### Outcome

**PASS locally for the pending-application slice; M1 creator verification is not complete.** The slice covers the application and status boundary for SRS FR-ACC-05, the creator profile data portion of FR-ACC-06, and independent initial User/CreatorProfile status handling from FR-ACC-09. It follows LLD §§3.1, 8.1, 8.4 and 12.1. It does not implement identity verification, payout KYC, profile Grid/Wishlist management, creator activation, admin authentication/MFA, or payment/payout processing.

### Delivered

- Authenticated `POST /v1/me/creator` creates one owner-linked `CreatorProfile`; authenticated `GET /v1/me/creator` returns the actual application state. Ownership comes from the authenticated session.
- The approved application fields are required `handle`, `bio`, `about`, and a nonempty `categories` list. A duplicate owner profile or handle returns 409. Both routes use the 10-requests-per-minute-per-user limit.
- The server sets `CreatorProfile.status` to `PENDING_VERIFICATION` and `payoutKycStatus` to `NOT_STARTED`. It does not change `User.status`, accept protected status/ownership/provider fields from clients, or fabricate verification records.
- `packages/domain` contains a reusable paid-feature eligibility policy requiring an active User and creator, verified identity, and verified payout KYC. The policy is unit-tested. There are no paid-offer publishing or payout handlers in this implementation to consume it yet.
- The web onboarding route at `/creator/onboarding` uses the real API and shared contracts and displays the application state. Mobile onboarding, profile Grid/Wishlist management, and creator edit operations were not added.

### Persistence and verification

- **Database:** no schema change or migration was needed; existing CreatorProfile ownership and handle uniqueness are used.
- **Unit tests:** workspace suite passed, 52 tests.
- **API integration:** auth and creator suites passed, 15 tests against the configured project PostgreSQL and Redis. Test-created users were uniquely scoped and cleaned up.
- **Other checks:** API, domain, API-types and web typechecks passed; lint, architecture check and formatting passed. API/domain and web builds passed in their respective implementation phases. The focused security review covered the auth/creator route identity, ownership, status, secret, CORS and validation boundaries; it found no vulnerabilities within that scope and is not a complete security audit.
- **OpenAPI gate:** `pnpm openapi:gate` remains unverified because its recursive `pnpm exec` failed in `apps/api` with `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL`; no generated temporary file remained.
- No Testcontainers, reset, `TRUNCATE`, migration, or `test:constraints` run occurred for this feature.

### Remaining boundaries

- OD-01, OD-04 and OD-15 remain open. No verification vendor, legal region, or admin permission matrix was inferred.
- Pending applications are recorded accurately, but provider-backed verification, approval/activation, and live paid-feature enforcement remain future work behind the applicable approvals.
- The existing `test:constraints` ledger artifact remains preserved and untouched.

## M1 first vertical slice — registration and authentication (2026-12-22)

### Outcome

**PASS locally — M1 registration, login, and session API are implemented against the existing local-credential architecture.** The slice covers SRS FR-ACC-01, FR-ACC-02, FR-ACC-04 and LLD §§3, 8.1, 8.4, 12.1. It does not implement external identity/age verification or creator onboarding. Those remain gated by existing decisions, including OD-04.

### Delivered

- `POST /v1/auth/register`: strict Zod validation, normalized unique email, 12–128 character password, explicit 18+ confirmation, Argon2id hash, and persisted local `AuthIdentity` plus `User`.
- `POST /v1/auth/login`: Argon2id verification, consistent 401 for unknown email/wrong password, and rejection of suspended/deleted users.
- `POST /v1/auth/refresh`: signed 15-minute HS256 access token with only `sub` and `sid` application claims, opaque 30-day rotating refresh token stored only as SHA-256 hash, and transactional one-time rotation. Reuse revokes every refresh token for that session.
- `POST /v1/auth/logout`: idempotently revokes the refresh-token session; subsequent access and refresh requests fail.
- `GET /v1/me`: verifies signature and expiry, checks current user status and active session in PostgreSQL on every request, and derives identity from the signed token. Client-supplied role/user headers do not grant access.
- Redis rate limits are applied at 10 requests per minute by IP and normalized account for registration/login, and by IP/session owner for refresh.
- Web routes provide registration and sign-in forms, loading/error states, age confirmation, session restoration and logout. Browser refresh tokens are held in tab-scoped session storage. Mobile provides the same journey and stores tokens with Expo SecureStore.
- CORS is limited to the configured web origin (default `http://localhost:3000`). `AUTH_ACCESS_TOKEN_SECRET` is required and must be at least 32 bytes. `.env` remains untracked.

### Database and tests

- Applied migration `20261222000000_m1_auth_sessions` to the authorized existing `creator_membership` database. It adds the stable refresh-session id and index; existing rows receive their own id as the legacy session id. No database was created or reset.
- API HTTP integration suite: **23/23 passed** against project PostgreSQL and Redis: 12 existing API regression tests and 11 M1 auth cases (valid/invalid/duplicate registration, age confirmation, unknown/wrong password, authenticated and expired access tokens, refresh rotation/reuse, concurrent refresh, logout, suspended user, independent users, rate limits, and forged identity/role headers). Test users were generated uniquely and cleaned by exact email after the run.
- Web auth shell/client tests: **3 passed**. API config/redaction tests: **3 passed**. Shared API schema tests: **2 passed**. Mobile Vitest reports no test files; the Android Expo export passed.
- Typecheck passed for API, web, and mobile. API Nest build and web production build passed; Android Expo export passed. Targeted ESLint passed for API, web, and mobile sources. Prettier check passed for changed source and documentation. The OpenAPI wrapper gate could not run because its `pnpm exec tsx` child hit `listen EPERM` on a temporary IPC socket; the checked-in OpenAPI document was updated to match the `/v1/me` route, but the wrapper gate is not claimed as passed.

### Remaining limitations and next work

- User-facing browser and mobile tests exercise rendering/client behavior, while server behavior is covered by actual HTTP/database integration tests. No hosted CI or cloud verification was performed.
- Strong age or identity verification, email verification, creator capability creation, admin authentication/MFA, and provider integrations are not part of this slice. No identity-provider decision was made.
- **Historical next-slice statement (superseded):** the next M1 vertical slice was authenticated creator onboarding. It now creates a `PENDING_VERIFICATION` creator profile and keeps paid publishing/payout disabled until approved verification requirements are satisfied.

## M0 closure verification (2026-12-21)

This is the latest verification record for the current checkout and supersedes conflicting historical claims below. The project database URL was loaded from `.env`; no disposable PostgreSQL was started in this follow-up.

### Owner-Approved M0 Deferrals and Exceptions

The project owner approved these exclusions on 2026-12-21. They are decisions about M0 acceptance, not successful verification, and do not alter SRS, HLD, LLD, or Engineering Standards.

| Item                                                        | Classification                               | Evidence and future checkpoint                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Existing five-test Testcontainers ledger constraints suite  | **DEFERRED — BEFORE M3**                     | Not run for this closure; suite and existing concurrent-post test remain intact. Run the full suite before M3 (Money).                                                                                                                                                                                       |
| Two moderate Expo-transitive `minimatch` advisories         | **ACCEPTED TEMPORARY RISK — BEFORE RELEASE** | GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 affect `minimatch@10.2.6`, reached through Expo 58 → `@expo/fingerprint@0.22.0`. Reassess before public production release. No incompatible override or dependency change was made.                                                                              |
| 96 Gitleaks matches in ignored dependency cache             | **ACCEPTED SCANNING-SCOPE EXCLUSION**        | All reported paths are under ignored `.pnpm-store/v11/files`. No matched values are recorded and findings are not individually cleared. Tracked/unignored source and Git-history scans passed. Routine source scanning excludes ignored dependency caches; dependency risk remains covered by package audit. |
| Hosted GitHub Actions CI                                    | **NOT VERIFIED; DEFERRED — BEFORE MERGE**    | No push, PR, or remote workflow was initiated. Hosted CI is a pre-merge/release checkpoint.                                                                                                                                                                                                                  |
| Test-only append-only ledger transaction `test:constraints` | **ACKNOWLEDGED — NO ACTION**                 | Existing evidence shows no ledger entries or balance impact. Preserve the row and follow `docs/runbooks/ledger-mismatch.md`; no cleanup or mutation is authorized or required.                                                                                                                               |

### Final outcome

**M0 COMPLETED — OWNER-APPROVED DEFERRALS.** The project owner’s latest direction approves M0 closure and progression to M1 with the exceptions below, including the incomplete alert rules/signals in Engineering Standards §9.2 item 13. This status records a milestone acceptance decision; it does not claim the deferred checks or alerts passed. The alerting gap is a known follow-up to address before production operations depend on these alerts.

### Latest follow-up

- **HTTP idempotency (LLD 8.5): PASS locally.** `@IdempotentPost()` opts in individual POST handlers. The interceptor validates the key, scopes by server-authenticated user and method/endpoint, calculates its own request hash, replays stored status/body for 24 hours, returns 422 on changed payload, releases failed reservations, and uses a renewable 5-minute reservation lease with a fencing token. It does not accept client-supplied identity or request hashes. Test-only auth and routes perform real notification writes; no production authenticated product POST route exists yet.
- **Project database and migrations:** A read-only inventory confirmed `creator_membership` had zero user tables before migration. `pnpm db:deploy` then applied all three checked-in migrations successfully: initial schema, outbox delivery, and HTTP idempotency. API and worker integration tests ran against this project database and configured Redis; test rows were scoped and cleaned. No backup was taken.
- **Important database test artifact:** A later attempt to adapt the DB ledger integration suite to a temporary schema did not isolate Prisma model queries as intended. That attempt left one `LedgerTransaction` row with idempotency key `test:constraints` and no entries. Its test users, ledger accounts, and idempotency records were removed by exact key/ID. Automatic review rejected a broad `TRUNCATE ... CASCADE` cleanup as too wide; that command was not retried. The append-only transaction row remains. The ledger mismatch runbook says not to edit ledger rows or balances; this row has no entries and no balance impact, so no reversal is appropriate. The cause is recorded here. The DB ledger suite has been restored to its prior Testcontainers-based implementation and was not rerun under the no-disposable-PostgreSQL instruction.
- **Integration tests on project services:** API passed 12/12; worker passed 11/11; the new rollback-only `pnpm --filter @creator/db test:project-int` passed 1/1. **24 project-service integration tests passed**. The new ledger test found and fixed a unique-key race: ledger transaction insertion now uses `ON CONFLICT DO NOTHING`, allowing a same-transaction replay lookup without aborting PostgreSQL transaction state. Its fixture transaction is rolled back. The existing five-test ledger constraints suite remains Testcontainers-based and was not run because disposable PostgreSQL is prohibited.
- **Metrics:** API request count and duration plus worker backlog, processed, retry, and dead-letter metrics now use OpenTelemetry with Prometheus scrape endpoints (API 9464, worker 9465 by default). Direct dependency `@opentelemetry/exporter-prometheus` 0.303.0 was added to API and worker with no version upgrades. API and worker exporter unit tests pass.
- **Other local checks:** `pnpm test:unit` passed 35 tests; `pnpm typecheck`, `pnpm lint`, `pnpm format`, and `pnpm build` passed locally on Node 26.15.1 / pnpm 12.30.1. `pnpm security:secrets` and `pnpm security:licenses` passed.
- **Migration drift:** `pnpm db:diff` now passes and reports `No difference detected` after the shadow-database permissions were fixed. A rerun of `pnpm db:deploy` reported no pending migrations.
- **Security and CI carry-forward:** `pnpm security:audit` still reports two moderate Expo-transitive `minimatch` advisories; no compatible fix or override was applied. The 96 ignored pnpm-store Gitleaks findings remain individually unattributed. Hosted CI/cloud deployment is unverified; no push was performed.

| Follow-up criterion                         | Status                          | Evidence                                                                                                                                                           |
| ------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| HTTP idempotency lifecycle                  | PASS locally                    | 12 real HTTP integration tests against project DB/Redis.                                                                                                           |
| Worker dispatch, retries, restart           | PASS locally                    | 11 worker integration tests; API and worker total is 23 against project DB/Redis.                                                                                  |
| Database ledger integration                 | PARTIAL                         | New rollback-only concurrent-post test passed on project DB; five-test constraints suite is owner-deferred until before M3.                                        |
| Project migrations                          | PASS locally                    | `pnpm db:deploy` applied all 3 migrations to the initially empty project DB.                                                                                       |
| Migration drift                             | PASS locally                    | `pnpm db:diff` reports no difference after shadow permissions were fixed.                                                                                          |
| API/worker metrics                          | PASS locally                    | Prometheus scrape tests pass for both services; bounded labels in instrumentation.                                                                                 |
| FakeClock / TestContext / ledger properties | PARTIAL                         | FakeClock, TestContext, randomized balance properties and one live concurrent ledger test pass; full DB suite remains unrun.                                       |
| Local quality/build gates                   | PASS locally                    | unit 35; typecheck, lint, format and build pass.                                                                                                                   |
| Dependency and secret follow-up             | ACCEPTED / EXCLUDED             | Secret/license checks pass; advisories are accepted temporary risk and ignored-cache findings are an approved scanning-scope exclusion.                            |
| Hosted CI                                   | NOT VERIFIED / DEFERRED         | Required before merge; not an M0 development blocker under owner-approved policy.                                                                                  |
| Engineering Standards §9.2 item 13 alerts   | **OWNER-APPROVED M0 EXCEPTION** | Alert rules/signals for webhook backlog, outbox lag, DEAD jobs, and ledger mismatch are absent or incomplete; address before production operations depend on them. |

**M0 COMPLETED — OWNER-APPROVED DEFERRALS.** M1 may begin. The alerting gap is an owner-approved M0 acceptance exception and remains an operational follow-up; the ledger suite, advisories, cache scan, hosted CI, and ledger artifact retain the classifications and checkpoints above.

### Environment and application verification

| Check                      | Status | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js / pnpm             | PASS   | Node.js `v26.15.1`; pnpm `12.30.1`.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Frozen install             | PASS   | `pnpm install --frozen-lockfile` completed; pnpm reported the lockfile up to date and skipped resolution.                                                                                                                                                                                                                                                                                                                                                                   |
| Typecheck                  | PASS   | `pnpm typecheck` passed with `DATABASE_URL` set to a disposable local PostgreSQL endpoint for Prisma client generation.                                                                                                                                                                                                                                                                                                                                                     |
| Lint                       | PASS   | `pnpm lint` passed on the final source state when run after Prisma generation.                                                                                                                                                                                                                                                                                                                                                                                              |
| Formatting                 | PASS   | The defined command `pnpm format` passed. `pnpm format:check` is not a defined script.                                                                                                                                                                                                                                                                                                                                                                                      |
| Unit tests                 | PASS   | `pnpm test:unit`: 17 passed (API 6, web 1, API types 4, domain 4, adapters 2). DB, worker and mobile currently have no unit test files and their unit scripts allow no tests.                                                                                                                                                                                                                                                                                               |
| Generic test command       | FAIL   | `pnpm test` fails because the mobile workspace has no test files and its generic test script does not use `--passWithNoTests`. Use the defined `pnpm test:unit` and `pnpm test:int` gates.                                                                                                                                                                                                                                                                                  |
| Integration tests          | PASS   | The defined command is `pnpm test:int` (`pnpm test:integration` is not defined). Final run: 10 passed (DB ledger 4, API 2, worker jobs/webhooks/restart 4). The physical process test passes after fixing shutdown latency, but the worker does not execute claimed jobs or dispatch outbox handlers; this test result does not establish full M0 work recovery.                                                                                                            |
| Build                      | PASS   | `pnpm build` passed, including web production build and Expo iOS and Android exports.                                                                                                                                                                                                                                                                                                                                                                                       |
| Expo dependency check      | PASS   | `pnpm --filter mobile exec expo install --check` passed using Expo's local bundled version map; the network lookup was unavailable, so Expo reported that validation was less reliable in offline mode.                                                                                                                                                                                                                                                                     |
| Prisma generate / validate | PASS   | Client generation and `prisma validate` passed on Node 26.15.1. Prisma's install hook warns that Prisma 7.10.1 lists Node 20.19+, 22.12+ and 24.x, but not 26; actual checks pass on 26, while vendor support remains unverified.                                                                                                                                                                                                                                           |
| Migration deploy / drift   | PASS   | The existing migration deployed to an empty, disposable PostgreSQL 19 container; `pnpm db:diff` reported no difference. The existing project database was not migrated.                                                                                                                                                                                                                                                                                                     |
| OpenAPI parity             | PASS   | `pnpm openapi:gate` matched generated API output to the existing baseline.                                                                                                                                                                                                                                                                                                                                                                                                  |
| Secret and license scripts | PASS   | `pnpm security:secrets` found no high-confidence patterns in source/CI paths; `pnpm security:licenses` found no AGPL/GPL/SSPL production dependency licenses.                                                                                                                                                                                                                                                                                                               |
| Dependency audit           | FAIL   | Fresh `pnpm security:audit` and `pnpm audit --prod` each report two moderate `minimatch` advisories, zero high/critical. Resolved `minimatch@10.2.6` comes through Expo 58's `@expo/fingerprint@0.22.0`, which requires `^10.2.6`; advisory fixes require `>=11.0.1` and `>=11.0.8`. The current latest fingerprint release remains 0.22.0, so there is no compatible fix. No override or suppression was applied. Advisories: GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. |

### Infrastructure, secret scan, and hosted CI

- **Compose validation: PASS.** `docker compose config --quiet` passed. PostgreSQL 19 and MinIO are healthy. The existing PostgreSQL 19 volume is attached to the PostgreSQL 19 container; the PostgreSQL 16 rollback volume was not deleted or mounted to PostgreSQL 19.
- **Redis Compose service: BLOCKED.** Port 6379 is occupied by a host listener. The environment blocks `sudo`/host process inspection, so its owner could not be identified; it was not stopped. A disposable Redis 8.12.2 container on port 16379 returned `PONG`; API integration and a worker-workspace ioredis check both connected successfully. The Compose Redis service itself is not healthy on its default port.
- **PostgreSQL safety: PASS.** No backup was taken, and no schema or data command was run against the existing project database. A read-only metadata query found 53 public tables in the running PostgreSQL 19 database; row contents were not inspected. Migration and integration tests ran only in disposable databases/containers.
- **MinIO source build: PASS.** The exact CI-pinned MinIO `RELEASE.2025-10-15T17-29-55Z` source built with Go 1.27.5. The source-built binary's temporary container returned HTTP 200 from `/minio/health/live`; an authenticated, read-only S3 `ListBuckets` request returned HTTP 200. The temporary instance used `/tmp`, not the existing MinIO volume.
- **Gitleaks broad scan: BLOCKED.** Gitleaks 8.30.1 scanned about 614 MB in 8m17s and reported 96 matches. All 96 paths are ignored content-addressed files under `.pnpm-store/v11/files` (third-party dependency cache): 49 `private-key`, 42 `generic-api-key`, 1 `gcp-api-key`, and 4 `jwt` rule matches. No match was found in tracked/unignored source by the exact CI-style scan (about 5.06 MB), and no actual application credential is confirmed. The 96 cache matches have not been mapped individually to upstream packages and classified as test fixtures versus false positives; therefore the broad investigation is not declared clean. No matched values were printed or copied into this report.
- **Hosted GitHub Actions: FAIL / NOT VERIFIED for this checkout.** The latest remote run is `50245510573` on commit `6ea251b91c418f235c47608016128ca7ec57c03c`; its `quality` job failed at `pnpm format`, and all later gates were skipped. The current local changes are uncommitted and have no hosted run. No push or workflow trigger was performed.

### M0 requirement review

| Requirement                                                  | Status       | Current evidence / gap                                                                                                                                                   |
| ------------------------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace boundaries, strict TypeScript, lint and formatting | PASS         | Typecheck, lint and formatting passed locally.                                                                                                                           |
| PostgreSQL schema, constraints and migration drift           | PASS         | Fresh migration and drift check passed on disposable PostgreSQL 19.                                                                                                      |
| Configuration validation and clock abstraction               | PASS         | Zod config validation tests pass; a `Clock` interface and `SystemClock` exist.                                                                                           |
| Fake clock and reusable test fixtures                        | FAIL         | The Engineering Standards' fake clock, `TestContext` and builders are not present; integration tests use real timers and direct fixtures.                                |
| Structured logs, request IDs and secret redaction            | PASS         | Pino request ID configuration and redaction tests exist and pass.                                                                                                        |
| OpenTelemetry and metrics baseline                           | FAIL         | API startup creates a named OpenTelemetry SDK, but no metrics service/exporter or runtime telemetry verification exists.                                                 |
| Outbox handler delivery                                      | FAIL         | `relayOutboxBatch()` marks events published and logs them, but does not dispatch them to handlers before acknowledging them.                                             |
| Scheduled-job execution                                      | FAIL         | The worker claims due jobs but discards the returned jobs; no job handler dispatch loop runs. Stuck-job recovery exists and is tested.                                   |
| Worker process shutdown                                      | PASS         | The physical SIGTERM test passes after changing shutdown to disconnect the unused Redis client immediately.                                                              |
| Worker restart recovery of actual work                       | NOT VERIFIED | The current restart test exercises outbox acknowledgement and stale-lock recovery, but there are no job handlers whose work can be asserted after restart.               |
| Webhook intake replay idempotency                            | PASS         | Replay integration test confirms one stored webhook event and one scheduled-job row; webhook job processing is not implemented in the worker.                            |
| HTTP request idempotency middleware                          | FAIL         | A database idempotency service exists and is integration-tested, but the LLD 8.5 `Idempotency-Key` middleware, 24-hour expiry behavior, and HTTP replay test are absent. |
| Adapter interfaces and fakes                                 | PASS         | Provider-neutral interfaces and local fakes exist.                                                                                                                       |
| Shared adapter contract suite                                | FAIL         | Existing adapter tests smoke-test fakes; no shared contract suite covering every adapter interface exists.                                                               |
| Ledger property and concurrency tests                        | FAIL         | Current tests check zero-sum constraints and one idempotency replay; randomized ledger property sequences and concurrent-hold coverage are absent.                       |
| Required operational runbooks                                | PASS         | Webhook backlog, outbox lag, DEAD jobs and ledger mismatch runbooks exist.                                                                                               |
| Hosted CI gates                                              | NOT VERIFIED | The latest hosted run failed before tests/build/security gates; current uncommitted tree was not run in hosted CI.                                                       |

### Remaining blockers and exact next task

1. **High — M0 runtime gaps:** implement outbox handler dispatch and scheduled-job handler execution with retry/idempotency semantics, then prove actual in-flight work survives a worker restart. Follow with the LLD 8.5 HTTP idempotency middleware and 24-hour replay semantics.
2. **High — M0 verification foundations:** add the shared adapter contract suite, reusable TestContext/builders/fake clock, and missing ledger property/concurrent-hold tests; complete vendor-neutral OpenTelemetry metrics instrumentation. Keep the work limited to M0.
3. **Moderate — dependency security:** retain the two Expo-transitive advisories as open until Expo ships a compatible patched dependency or a reviewed compatible Expo update is available; do not force a major override.
4. **Moderate — secret scan:** map the 96 ignored pnpm cache findings to their dependency origins and confirm which are fixtures or false positives without exposing matched values.
5. **Moderate — infrastructure:** identify the port 6379 listener or verify Compose Redis through a temporary local override after the listener is understood; leave unrelated services untouched.
6. **High — hosted verification:** after review and authorization to publish the current work, run the complete GitHub Actions workflow on the exact reviewed commit and resolve any failures.
7. **Compatibility — runtime support:** reconcile the Node 26 project requirement with Prisma 7.10.1's published/install-time supported Node lines before treating the combination as vendor-supported.

**Historical next task (superseded):** outbox/scheduled-job work was subsequently implemented; M1 is authorized by the current owner-approved closure decision.

## Historical technology stack modernization status (2026-12-18; superseded by M0 closure above)

This section supersedes the earlier recovery audit below for the current checkout. M0 business scope has not changed and M1 has not started.

### Current outcome

- The existing monorepo was upgraded in place. Workspace boundaries, Prisma schema and migration files, API contracts, and M0 features were preserved.
- **Implemented and locally verified:** pnpm 12.30.1; TypeScript 6.0.3; NestJS 12.7.2; Prisma 7.10.1; React web 19.3.1; React Router 8.5.5; Vite 8.4.4; Expo SDK 58.1.4; Expo Router 58.1.1; React Native 0.88.2; PostgreSQL 19.0; Redis 8.12.2; ioredis 6.2.0; Vitest 5.1.2; ESLint 10.17.0; Prettier 3.10.3; Testcontainers 12.2.3. Exact resolved stack is in `TECH_STACK_COMPATIBILITY.md`.
- **Verification runtime limitation:** checks ran with Node 22.23.5 and pnpm 12.30.1. The repository and CI now require Node 26.13.0; Node 26 was unavailable locally, and all project commands reported the engine mismatch. The successful checks therefore do not certify Node 26 behavior.
- **Database migration:** logical dump from a read-only PostgreSQL 16 volume copy was restored to a separate PostgreSQL 19 volume. The original `untitledfolder2_postgres_data` volume remains untouched. Restored PG19 reports 53 public tables, 146 indexes, 465 constraints and `btree_gist` 1.9. Baseline migration SQL, Prisma migration deploy, schema validation, drift check and PostgreSQL 19 ledger tests passed.
- **Tests and builds:** typecheck, lint, format, unit tests, integration tests, full monorepo build, Expo dependency check, Android export, iOS export, and OpenAPI gate passed locally. The precise test counts and environment notes are in `TECH_STACK_COMPATIBILITY.md`.
- **Infrastructure:** Compose config validation passed. The PostgreSQL 19 Compose service is running and healthy on port 5432 using the v19 volume. Starting Compose PostgreSQL/Redis together failed because host port 6379 is already occupied. Redis 8.12.2 was exercised in integration tests. MinIO’s updated Debian 13 image built and a temporary container passed its health check; the CI Go 1.27.5 source rebuild was not run locally.
- **Security:** project secret and license scripts passed. Gitleaks 8.30.1 found no leaks in tracked/unignored files or the two-commit Git history. A broad working-directory scan was interrupted after 6m17s and reported 96 findings in ignored/generated content; the scan is incomplete and those findings were not individually triaged. The production dependency audit reports two moderate Expo-transitive `minimatch` advisories; the patched version is outside Expo’s current declared range, so no override was applied.
- **Hosted CI/cloud:** no GitHub Actions run or cloud deployment was executed. These remain unverified.

### M0 conclusion and next work

**Historical conclusion (superseded):** this earlier record listed pending verification items that were subsequently reviewed. See the current M0 completion decision and owner-approved classifications at the top of this document.

**Exact next task:** run the frozen install, full check suite and security audit with Node 26.13.0; use non-conflicting ports or stop the unrelated local Redis listener to verify all Compose services, and rerun the CI MinIO source-build step. Preserve both PostgreSQL volumes and keep the PG16 rollback volume available.

## Historical repository recovery audit (superseded 2026-12-18)

This section records the current continuation audit. It supersedes any conflicting historical verification statement below when describing the state of this checkout today.

### Repository state

- Existing repository preserved; branch `main` at `6ea251b` (`second commit`), tracking `origin/main`. Recent history also includes `2cee265` (`first commit`).
- Working tree contains a pre-existing user modification to `.gitignore`; it was not changed during this audit.
- The requested baseline documents exist as `Agents.md`, `Readme.md`, and the versioned files under `docs/` (`Creator Membership Platform — SRS/HLD/LLD v1.0.md` and `Creator Membership Platform — Engineering Standards (Dev Guide) v1.0.md`). The requested status, plan and decision documents are under `docs/`.
- Nine workspace projects are configured: API, worker, mobile, web, and adapters, API types, DB and domain packages (4 apps + 5 packages). Existing source, a Prisma schema/migration, tests, docker-compose configuration, CI workflow and generated build artifacts are present.
- GitHub remote `origin` is configured, but this audit did not inspect or execute a hosted Actions run. Hosted verification remains **unverified**.

### Current verification run

| Check                                                               | Current result                    | Evidence / limitation                                                                                                                                                                                                           |
| ------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker compose config --quiet`                                     | **PASS (locally verified)**       | Command exited 0. This validates Compose syntax/configuration only, not service health.                                                                                                                                         |
| `pnpm typecheck`                                                    | **BLOCKED before project checks** | Installed `pnpm` is 11.25.0 while the repository pins 10.18.3. pnpm attempted its package-manager bootstrap/install and failed creating `/home/heena/.local/share/pnpm/store/v11` (`ENOENT`). No typecheck result was produced. |
| `pnpm lint`, `pnpm test:unit`, `pnpm test:int`, `pnpm build`        | **NOT RUN in this audit**         | Same package-manager bootstrap issue would prevent reliable invocation; do not treat historical pass statements below as a fresh run.                                                                                           |
| `pnpm format` equivalent (`./node_modules/.bin/prettier --check .`) | **PARTIAL PASS**                  | Initial whole-repository check found `docs/IMPLEMENTATION_STATUS.md` unformatted. The three updated status documents were formatted and checked successfully with Prettier; the full repository check has not been rerun.       |
| `docker compose up` / runtime services                              | **NOT VERIFIED**                  | Only Compose configuration parsing was checked in this audit.                                                                                                                                                                   |
| Hosted CI / cloud deployment                                        | **NOT VERIFIED**                  | No run/deployment evidence was examined or produced.                                                                                                                                                                            |

The current checks do not establish that M0 is closed. Previous detailed M0 test and infrastructure outcomes remain historical evidence only until they are rerun in an environment with the pinned pnpm version and required services available.

### M0 recovery conclusion

**Historical conclusion (superseded):** this audit predates the current local verification and owner-approved M0 closure policy. Hosted CI remains deferred as described above; M1 is authorized to begin.

**Historical next task (superseded):** the current local verification is recorded at the top of this document; owner-approved policy authorizes M1 progression.

**Analysis date:** 2026-12-17  
**Scope:** Phase 1 documentation and M0 Foundation implementation  
**Application implementation:** **M0 FOUNDATION PRESENT; CURRENT VERIFICATION INCOMPLETE; HOSTED CI AND CLOUD CLOSURE NOT VERIFIED; M1+ NOT STARTED**

## Repository evidence

The repository currently contains source and design documents plus two database companion artifacts:

- SRS v1.0
- HLD v1.0
- LLD v1.0
- Engineering Standards v1.0
- `docs/schema.prisma`
- `docs/constraints.sql`

M0 foundation code and configuration were added under `apps/`, `packages/`, `prisma/`, `.github/` and local-service configuration. No M1 or later business feature has been implemented.

## Status rules

| Status          | Meaning                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------- |
| NOT_IMPLEMENTED | No repository evidence or source document status proves implementation                        |
| PARTIAL         | Repository evidence proves a subset; the remaining scope is stated by the record              |
| DEFERRED        | Explicitly P2 or not launch scope                                                             |
| GATED           | Wave 3 or another region/legal gate must be approved before implementation/enablement         |
| DOCUMENTED_ONLY | Design, contract or database artifact exists in source docs; application code is not verified |

The source documents are design baselines, not implementation evidence.

## Milestone status

| Milestone                     | Scope                                                                                           | Status                                   | Blocking conditions                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| M0 Foundation                 | Monorepo, CI, PostgreSQL, Redis, MinIO, outbox, scheduler, idempotency, adapters, observability | **COMPLETED — OWNER-APPROVED DEFERRALS** | See owner-approved exceptions and remaining risks above; hosted CI deferred before merge. |
| M1 Identity and creators      | Registration, 18+, sessions, creator/verification, admin MFA                                    | **PARTIAL — AUTH + CREATOR APPLICATION** | Verification/activation and admin auth/MFA remain; OD-01/OD-04/OD-06/OD-15 apply          |
| M2 Content and media          | Upload, media pipeline, previews, posts, signed delivery                                        | **NOT IMPLEMENTED**                      | OD-14/OD-17/OD-21                                                                         |
| M3 Money                      | Ledger, packs, checkout, webhooks, subscriptions, chargebacks, payouts                          | **NOT IMPLEMENTED**                      | OD-02/OD-03/OD-07/OD-08/OD-09/OD-10                                                       |
| M4 Wave 1 services and safety | Messaging, custom requests, discovery basics, follow/report/block/admin/audit                   | **NOT IMPLEMENTED**                      | M0-M3 plus OD-10/OD-15/OD-16                                                              |
| M5 Wave 2                     | Consultations, live events, metering, Notify Me/reminders                                       | **NOT IMPLEMENTED**                      | M3/M4 plus OD-04/OD-13                                                                    |
| M6 Other P1                   | Nearby, For You, feed, greetings, referrals, Creator mode                                       | **NOT IMPLEMENTED**                      | M4/M3; OD-11/OD-29                                                                        |
| M7 Wave 3                     | Regional offline meetings                                                                       | **NOT IMPLEMENTED / GATED**              | OD-01/OD-04/OD-18/OD-19/OD-20 plus legal/signoff                                          |

## Wave status

| Wave      | Source scope                                                                                                                          | Status                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Wave 1 P0 | Accounts, discovery/follow, membership, posts/media, credits/ledger, paid messaging, custom requests, report/block, dashboards, audit | **NOT IMPLEMENTED**                                                |
| Wave 2 P1 | Consultations, live events, Notify Me, reminders/live alerts                                                                          | **NOT IMPLEMENTED / GATED BY PROVIDERS**                           |
| Wave 3 P1 | Offline meetings                                                                                                                      | **NOT IMPLEMENTED / GATED BY REGION, LEGAL, VERIFICATION, SAFETY** |
| Other P1  | Nearby, For You, activity feed, creator greetings, referrals, mobile Creator mode                                                     | **NOT IMPLEMENTED**                                                |
| P2        | One-off unlocks, tiers/trials, wishlist gifting                                                                                       | **DEFERRED**                                                       |

## M0 verified outcomes

| Acceptance criterion                  | Actual outcome                                                                                                                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pnpm monorepo and strict TypeScript   | PASS: 9 workspace packages/apps, Node 22, pinned pnpm 10.18.3, strict tsconfig                                                                                                                                                  |
| Local PostgreSQL                      | PASS: Docker container running and healthy on port 5432                                                                                                                                                                         |
| Local Redis                           | PASS: host Redis responded `PONG`; Redis compose service is configured for CI/local use                                                                                                                                         |
| MinIO object storage                  | PASS/ACTUAL: Real MinIO server built from source, local Docker image, S3 endpoint on port 9000                                                                                                                                  |
| Prisma schema and migration           | PASS: baseline migration applied; schema/constraints drift check reported no differences                                                                                                                                        |
| Testcontainers                        | PASS: ledger integration suite starts a fresh PostgreSQL 16 container and applies the baseline migration                                                                                                                        |
| Database constraints                  | PASS: real PostgreSQL tests passed zero-sum, append-only and ledger balance behavior                                                                                                                                            |
| Config and injected Clock             | PASS: Zod config boot validation and `Clock`/`SystemClock` foundation present                                                                                                                                                   |
| Structured logging and error handling | PASS: Pino, redaction, problem+json filter and vendor-neutral OpenTelemetry SDK wiring present                                                                                                                                  |
| Ledger and idempotency foundation     | PASS: real PostgreSQL replay test and ledger posting test passed                                                                                                                                                                |
| Outbox and durable scheduler          | PASS: PostgreSQL outbox relay, stuck-job recovery and replay tests passed                                                                                                                                                       |
| Restart/replay verification           | PASS ACTUAL: `worker.restart.int.spec.ts` starts the real worker process twice, verifies stuck-job recovery and outbox dispatch across the stop/restart; `jobs.int.spec.ts` and `webhooks.int.spec.ts` cover reclaim and replay |
| Webhook intake                        | PASS: provider/event deduplication and one durable `WEBHOOK_PROCESS` job replay test passed                                                                                                                                     |
| Adapter interfaces and fakes          | PASS: payment, verification, chat, call, live, push and safety-scan interfaces/fakes compile and contract-test                                                                                                                  |
| Vitest and integration harness        | PASS: unit and real-PostgreSQL integration suites passed                                                                                                                                                                        |
| Typecheck and lint                    | PASS: workspace typecheck and zero-warning lint pass                                                                                                                                                                            |
| Formatting                            | PASS: Prettier check pass                                                                                                                                                                                                       |
| Builds                                | PASS: packages, API, worker, web and mobile exports build                                                                                                                                                                       |
| Web route bootstrap                   | PASS: React Router shell has a focused server-rendered unit test and Vite build                                                                                                                                                 |
| Expo navigation bootstrap             | PASS: Expo Router 55.0.18, React 19.2.0, RN 0.83.10; iOS/Android export passes                                                                                                                                                  |
| CI                                    | CONFIGURED ONLY: workflow contains migration, typecheck, lint, format, unit, integration, build and real-MinIO S3 steps; GitHub Actions was not executed locally                                                                |

Provider-specific live integrations are not enabled: no payment, payout, identity, chat, call, live, push or safety-scan vendor has been selected, and fakes remain the only implementations.

## Full M0 audit

### Frontend routing technical decisions

- Web: React Router DOM 7 was selected as the minimal standard router because no web router was prescribed by the source documents. It provides a neutral browser router and app-shell outlet without adding creator/admin or business routes.
- Mobile: Expo SDK 55.0.32 was selected for targeted toolchain remediation. Expo Router 55.0.18, React 19.2.0, RN 0.83.10, screens ~4.23.0 and safe-area ~5.6.0 are aligned by `expo install --check`.

| Layer             | Status                      | Evidence / limitation                                                                                                                       |
| ----------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend API       | LOCALLY VERIFIED            | NestJS bootstrap, Zod config, Pino logging, problem+json filter, Prisma and Redis providers, health route and API integration tests pass    |
| Worker            | LOCALLY VERIFIED            | Real worker process restart, outbox relay, stuck-job recovery, due-job claiming and webhook replay integration tests pass                   |
| React web         | FOUNDATION ROUTING VERIFIED | React Router DOM 7 is configured with a neutral `/` shell and `RouterProvider`; no M1 creator/admin route or business screen is implemented |
| Expo mobile       | FOUNDATION ROUTING VERIFIED | Expo Router 55.0.18 is configured for Expo SDK 55 with `_layout.tsx` and a neutral `/` index route; iOS/Android export passes               |
| Database          | VERIFIED                    | Prisma schema, baseline migration, constraints, migration drift, Testcontainers ledger suite and local PostgreSQL integration pass          |
| Redis             | VERIFIED                    | Local Redis responds PONG and API/worker dependencies are configured with real integration coverage                                         |
| MinIO/S3          | VERIFIED                    | Real MinIO server is healthy on port 9000; bucket/create/upload/list and local container health pass                                        |
| Outbox/scheduler  | VERIFIED                    | PostgreSQL SKIP LOCKED outbox relay, stuck-job recovery, due-job claim and child-process restart tests pass                                 |
| Idempotency       | VERIFIED                    | Ledger and database idempotency replay, hash conflict and P2002 handling are implemented and tested                                         |
| Adapters          | FOUNDATION VERIFIED         | Vendor-neutral interfaces and fakes pass contract tests; live vendor implementations remain blocked                                         |
| Infrastructure/CI | PARTIAL                     | Local Docker, migration and quality gates pass; GitHub Actions was not executed and cloud deployment/runbooks depend on OD-05               |

Confirmed M0 defects fixed during the audit:

- Worker loop now claims due scheduled jobs.
- Outbox relay uses a PostgreSQL transaction with `FOR UPDATE SKIP LOCKED`.
- API and worker now have explicit Redis clients/providers.
- Database idempotency service and P2002 replay handling were added.
- Object-storage adapter and fake were added alongside existing vendor adapters.
- Vite config was added for the web foundation.
- Duplicate unused mobile route entry was removed and mobile lint/build dependencies were corrected.
- Mobile React peer dependencies were aligned.
- M0 alert runbooks were added for ledger mismatch, webhook backlog, outbox lag and DEAD jobs.
- Ledger integration now uses a fresh PostgreSQL Testcontainer.

## Verified locally

| Area                 | Evidence                                                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Monorepo/toolchain   | pnpm 10.18.3, Node 22, strict TypeScript, workspace build/typecheck/lint pass                                                |
| Local PostgreSQL     | PostgreSQL 16 container healthy on port 5432; migration deployed; drift clean                                                |
| Local Redis          | Redis container/host responds `PONG`; API and worker Redis clients pass integration checks                                   |
| Local MinIO          | Real MinIO server healthy on port 9000; bucket/create/upload/list verified                                                   |
| Database constraints | PostgreSQL ledger replay, zero-sum, append-only and reconciliation tests pass                                                |
| Worker               | Outbox relay, stuck-job recovery, due-job claim and child-process restart/replay pass                                        |
| Frontends            | React Router shell unit test passes; Expo Router iOS/Android export passes                                                   |
| CI configuration     | Workflow YAML parses; Docker Compose validates; pinned action/ pnpm tags and required test/migration/build steps are present |

## Verified on GitHub Actions

**None.** No GitHub remote or connected GitHub repository was available in this workspace, and no hosted run was initiated or completed.

## Engineering Standards CI Gate Status

| Gate                     | Local result                                                                                                                                                             | Hosted Actions result |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| 1 Static                 | PASS: typecheck, lint, zero-warning boundary rule pass                                                                                                                   | NOT EXECUTED          |
| 2 Unit                   | PASS: domain, API, adapter and web shell unit tests pass                                                                                                                 | NOT EXECUTED          |
| 3 PostgreSQL integration | PASS: Testcontainers ledger, API health/Redis/Postgres, worker/outbox/restart suites pass                                                                                | NOT EXECUTED          |
| 4 Adapter contract       | PASS: local fakes pass adapter contract test; live vendor suites remain blocked                                                                                          | NOT EXECUTED          |
| 5 Migrations             | PASS: deploy and drift checks pass                                                                                                                                       | NOT EXECUTED          |
| 6 OpenAPI/API parity     | PASS: health-only `docs/openapi.json` matches generated API; removal parity check passes                                                                                 | NOT EXECUTED          |
| 7 Security               | PARTIAL/BLOCKED: local pattern scan, pinned Gitleaks Docker scan and license check pass; narrow compatible overrides reduced audit to 39 vulnerabilities/36 advisory IDs | NOT EXECUTED          |
| 8 Build                  | PASS: API, worker, web, mobile and packages build                                                                                                                        | NOT EXECUTED          |

The OpenAPI gate is intentionally health-only: the current API exposes only `GET /v1/health`. It validates exact parity, OpenAPI 3 format and removal of previously baselined paths/operations.

## Not verified

- Hosted GitHub Actions execution.
- Hosted CI PostgreSQL/Redis/MinIO services.
- Hosted dependency-audit result and secret/license scan.
- Coverage threshold enforcement (OD-30).
- Cloud hosting, deployment, secrets manager, key rotation, backup/restore and observability vendor.
- Kubernetes/container orchestration restart and full multi-worker crash recovery.

## Remaining blockers

1. GitHub repository connection or hosted-run access is required to verify GitHub Actions.
2. Cloud provider, hosting environment and secrets manager must be selected under OD-05.
3. Coverage threshold values remain open under OD-30.
4. `pnpm audit --prod` exits non-zero with 39 vulnerabilities (29 high, 10 moderate) after safe overrides; a hosted CI audit gate remains blocked.
5. The pinned Gitleaks Docker scan passes locally. Hosted confirmation remains unavailable.
6. Coverage thresholds remain open under OD-30; no numeric coverage gate was invented.
7. Husky/lint-staged files exist, but the workspace is not a Git repository, so pre-commit hook execution could not be verified.

## Dependency vulnerability detail

`pnpm security:audit` returns 39 production vulnerabilities: 29 high and 10 moderate.

- Retained safe overrides: `postcss 8.5.35` and `decode-uri-component 0.5.1`. Both pass Prisma generation/typecheck and Expo iOS/Android export.
- Reverted unsafe overrides: `effect 3.22.1` broke Prisma generated declaration parsing; `image-size 2.0.3` with an Expo candidate broke Metro bundling.
- Remaining advisory IDs: `1115356`, `1124011`, `1145093`, `1153174`, `1239765`, `1239766`, `1242523`, `1242526`, `1244623`, `1248071`, `1250818`, `1251034`, `1251052`, `1251100`, `1251101`, `1251102`, `1251103`, `1251104`, `1251105`, `1251106`, `1251107`, `1251110`, `1251111`, `1251112`, `1251113`, `1251114`, `1251115`, `1251116`, `1251117`, `1251319`, `1251320`, `1251594`, `1251643`, `1251785`, `1251786`, `1253088`.
- Remaining groups require explicit major/toolchain decisions: Prisma `effect`/`deepmerge-ts`, OpenTelemetry 0.217.0/2.8.0/2.9.0 packages, Expo CLI `tar 8.x`, `glob 14.0.6`, `minimatch 11.0.8`, and `image-size 2.0.3`.
- The workflow does not suppress or ignore findings. `pnpm audit --prod --audit-level=low` remains a CI failure.

## Exact M0 verification commands and outcomes

| Check                       | Exact command                                                                                                            | Outcome                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| MinIO health                | `curl -fsS http://localhost:9000/minio/health/live && echo 'MINIO_LIVE'`                                                 | PASS                                                                                       |
| MinIO Docker health         | `docker compose ps minio`                                                                                                | PASS: `Up ... (healthy)`                                                                   |
| MinIO S3 API                | `aws --endpoint-url http://localhost:9000 s3 mb s3://creator-media`, upload, and list                                    | PASS: bucket created, file uploaded and listed                                             |
| OpenAPI generation/parity   | `pnpm openapi:generate && pnpm openapi:gate`                                                                             | PASS: health-only baseline generated and matches                                           |
| Secret redaction            | API unit suite and `pnpm security:secrets`                                                                               | PASS: unit test asserts redaction; local pattern scan found no high-confidence secrets     |
| Pinned Gitleaks secret scan | `docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:v8.21.2 dir /repo --no-banner --exit-code 1`                       | PASS locally: no leaks found                                                               |
| Gitleaks Docker scan        | `docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:v8.21.2 dir /repo --no-banner --exit-code 1`                       | PASS: no leaks found                                                                       |
| License check               | `pnpm security:licenses`                                                                                                 | PASS: no AGPL/GPL/SSPL or unknown production licenses                                      |
| Dependency audit            | `pnpm security:audit`                                                                                                    | FAIL: 39 vulnerabilities, 29 high and 10 moderate                                          |
| Migration deploy            | `pnpm db:deploy` with `DATABASE_URL=postgresql://creator:creator@localhost:5432/creator_membership`                      | PASS: 1 migration applied/no pending migration                                             |
| Migration drift             | `pnpm db:diff` with migration, schema and shadow database                                                                | PASS: `No difference detected`                                                             |
| Unit tests                  | `pnpm test:unit`                                                                                                         | PASS: adapter, API, domain and API-types tests pass                                        |
| PostgreSQL integration      | `pnpm test:int`                                                                                                          | PASS: 4 ledger Testcontainer tests, 4 worker tests and 2 API tests pass                    |
| Typecheck                   | `pnpm typecheck`                                                                                                         | PASS                                                                                       |
| Lint                        | `pnpm lint`                                                                                                              | PASS                                                                                       |
| Formatting                  | `pnpm format`                                                                                                            | PASS after formatting `IMPLEMENTATION_STATUS.md`                                           |
| Builds                      | `pnpm build`                                                                                                             | PASS: packages, API, worker, web and mobile exports                                        |
| Restart/replay              | `apps/worker/src/worker.restart.int.spec.ts`, `jobs.int.spec.ts`, and `webhooks.int.spec.ts` run through `pnpm test:int` | PASS after physical child-process stop/restart plus database reclaim/outbox/webhook replay |
| Docker Compose              | `docker compose config --quiet`                                                                                          | PASS                                                                                       |
| CI workflow YAML            | Python `yaml.safe_load(.github/workflows/ci.yml)`                                                                        | PASS                                                                                       |
| Dependency audit            | `pnpm audit --prod`                                                                                                      | FAIL: 39 vulnerabilities in transitive dependencies                                        |

**Not actually run:** Kubernetes/container orchestration restart recovery, GitHub Actions on hosted runners, and a full multi-worker crash-recovery drill. The worker child-process test provides bounded physical process stop/restart evidence; it is not a cluster-level recovery test.

## Phase 1 evidence boundary

The following statements describe the repository state during the completed Phase 1 analysis only:

- The source documents and companion database artifacts were present.
- The five requested documentation files did not exist before Phase 1 and were created by that analysis.
- No implementation status was inferred from source documents alone.

Application code, migrations and runtime configuration now exist because the separate M0 milestone was subsequently implemented.

## Existing assets

| Asset             | Relevance                                           | Implementation status                                                              |
| ----------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `schema.prisma`   | Companion LLD database model                        | Source artifact used to create and verify the applied M0 migration                 |
| `constraints.sql` | Ledger, append-only, uniqueness, checks and indexes | Source artifact applied in the baseline M0 migration and tested against PostgreSQL |
| Five Phase 1 docs | This analysis milestone                             | Created during Phase 1 and preserved during M0                                     |

## Phase 1 verification record

- Phase 1 verified the four source documents, the companion schema and constraints artifacts, and the initial absence of the five requested documentation files.
- Phase 1 did not perform or claim application implementation.
- M0 implementation and verification are recorded separately in this document under the M0 milestone, outcomes and exact commands.
