# Creator Membership Platform — Engineering Standards (Dev Guide) v1.0

Dec 4, 2026 · @Abuzar Ahmed

## 1. Purpose and how to use this guide

This guide fixes how code is written, tested, logged and reviewed on the platform, so a two-person team ships the ledger, entitlement and payment paths without regressions. It sits between the LLD and the first line of code: the LLD says what to build, this guide says how.

| Question | Where the answer lives |
| --- | --- |
| What must the product do? | SRS v1.0 |
| Which components and boundaries? | HLD v1.0 |
| Tables, state machines, jobs, API | LLD v1.0, `schema.prisma`, `constraints.sql` |
| How do I write, test and log it? | This guide |

Rules are marked **MUST** (enforced by lint, CI or review) or **SHOULD** (default, deviate with a reason in the PR). Where this guide and the LLD disagree, the LLD wins for behavior and this guide wins for style; fix the one that is wrong in the same PR.

Three principles drive every rule below:

1. **Money and access first.** Anything that moves credits, grants an entitlement or serves protected media gets the strictest tests and the most logging.
2. **State is the truth, jobs are hints.** Code must be safe to run twice, late or out of order.
3. **The database enforces what code forgets.** Constraints and triggers in `constraints.sql` are the last line of defense, never the only one.

## 2. Stack, tooling and local setup

The stack follows HLD Section 4 and your existing Node, Prisma and PostgreSQL experience. Versions are pinned in `package.json` and `.nvmrc`; upgrade deliberately, not by drift.

| Area | Choice | Rule |
| --- | --- | --- |
| Runtime | Node.js LTS, pnpm workspaces | MUST pin version in `.nvmrc` and `engines` |
| Language | TypeScript with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | MUST. No `any` without a comment and a ticket |
| Backend | NestJS on Express | Modules map 1:1 to LLD modules |
| Data access | Prisma, raw SQL only for ledger-critical queries | MUST use `$queryRaw` tagged templates, never string concatenation |
| Validation | zod schemas shared via `packages/api-types` | MUST validate every request body, query and webhook payload |
| Tests | Vitest (or Jest), Supertest, Testcontainers for PostgreSQL, fast-check | MUST run against real PostgreSQL for DB-touching tests |
| Logging | pino with `nestjs-pino` | MUST be structured JSON, see Section 7 |
| Tracing, metrics | OpenTelemetry SDK, Prometheus-style metrics | SHOULD export through the managed observability vendor |
| Lint, format | ESLint (typescript-eslint, boundaries, security), Prettier | MUST pass in CI with zero warnings |
| Hooks | Husky + lint-staged | SHOULD run lint and affected tests on commit |
| Config | `.env` locally, secrets manager in cloud, validated at boot with zod | MUST fail fast on missing or invalid config |

### Local setup

1. `docker compose up -d` starts PostgreSQL 19 and Redis 8 (and a local S3-compatible store such as MinIO). Preserve PostgreSQL 16 data in its original volume and use a verified logical dump/restore for any major-version move.
2. `pnpm install`, then `pnpm db:migrate` (applies `schema.prisma` migrations including `constraints.sql`) and `pnpm db:seed` (credit packs, flags, one admin, sample creators).
3. `pnpm dev` runs API and worker; `pnpm test` runs unit and integration suites.
4. All third-party providers run as **fakes** locally (`ADAPTER_MODE=fake`); real provider keys never go in a developer `.env`.

A new developer MUST be able to reach a passing `pnpm test` in under 30 minutes from a clean clone; if not, fix the setup, not the person.

## 3. Repo structure, layering and enforced boundaries

The layout is the LLD's (apps: api, worker, mobile, web; packages: db, domain, api-types, adapters). The rule that matters is who may import whom, and it is enforced by lint, not by memory.

| Layer | May import | MUST NOT import |
| --- | --- | --- |
| `packages/domain` (pure logic: ledger rules, state machines, pricing, access policy) | Other domain files, plain TypeScript libs | Prisma, Nest, fs, network, `Date.now()`, `Math.random()` |
| Repository | `packages/db`, domain types | Controllers, other modules' tables |
| Service | Repositories, domain, other modules' **exported service interfaces**, adapters via interfaces | Controllers, vendor SDKs |
| Controller | Services, zod schemas | Repositories, Prisma |
| `packages/adapters` | Vendor SDKs, adapter interfaces | Services, repositories |

To enforce it, configure `eslint-plugin-boundaries` (or `no-restricted-imports`) with these element types and fail CI on any violation. Add a rule that bans `new Date()` and `Date.now()` outside a single `Clock` provider, so time can be controlled in tests.

### Module rules

1. **One transaction per mutation.** A change affecting money or access commits state, ledger rows, scheduled jobs and the outbox event in one `prisma.$transaction`. Services own the transaction; repositories accept a transaction client.
2. **No cross-module table writes.** The ledger module writes ledger tables; everyone else calls its service (`ledger.post(...)`).
3. **Domain functions are pure and total.** `transition(state, event, actor, now)` returns the next state plus the effects to write; it never performs them.
4. **Adapters hide vendors.** Services depend on `PaymentsAdapter` and friends from LLD Section 7.4. Each adapter has a fake in `packages/adapters/fakes` and a shared contract test suite.
5. **Feature flags are read through one `FlagService`.** Clients never decide availability; the backend does.

### Folder shape inside a module

```text
apps/api/src/modules/membership/
  membership.module.ts
  membership.controller.ts      # HTTP only: parse, call service, map response
  membership.service.ts         # use cases, transactions
  membership.repository.ts      # Prisma calls only
  membership.dto.ts             # zod schemas + inferred types
  membership.service.spec.ts    # unit/integration tests live next to code
  index.ts                      # the only file other modules may import
```

## 4. Coding standards

### 4.1 Naming and style

- Files `kebab-case.ts`; classes and types `PascalCase`; functions and variables `camelCase`; constants `UPPER_SNAKE_CASE`; Prisma enums `UPPER_SNAKE_CASE` as in the schema.
- Services are named by use case (`activateMembership`, `holdCreditsForOrder`), not by CRUD (`updateSubscription`).
- Functions SHOULD stay under about 40 lines; a service method that needs a comment block to explain its steps is two methods.
- Prefer discriminated unions and exhaustive `switch` (with a `never` check) for states and events, so a new enum value breaks the build instead of production.
- No default exports except where a framework requires them. No barrel files outside a module's `index.ts`.

### 4.2 Money, credits and time

- **MUST** store provider money as integer minor units plus ISO currency, and ledger amounts as integer credits. Never use `number` for fractional money, never floats.
- **MUST** convert money to credits in one function (`creditsFromMinor`) using the configured credit value, and compute fees in one function (`splitFee(gross, commissionBps)`), both pure and unit-tested.
- **MUST** use `bigint` in TypeScript for ledger balances and sums; Prisma returns `BigInt` for those columns.
- **MUST** get the current time from an injected `Clock`. All timestamps are UTC; clients localize.

### 4.3 Errors

Every failure the client can act on is a typed domain error with a stable code from LLD Section 12.8, mapped to problem+json by one global filter.

```ts
export class DomainError extends Error {
  constructor(
    readonly code: 'INSUFFICIENT_CREDITS' | 'INVALID_STATE' | 'NOT_ENTITLED' | 'REGION_DISABLED' | 'VERIFICATION_REQUIRED' | 'BLOCKED',
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) { super(message); }
}

// usage
if (balance < price) throw new DomainError('INSUFFICIENT_CREDITS', 402, 'Not enough credits', { needed: price, have: balance });
```

- Expected failures are `DomainError`; unexpected ones propagate and become 500 with a request id. Never swallow an error with an empty `catch`.
- Never leak internals (SQL, stack traces, provider messages) in a response.

### 4.4 Validation

Validate at the edge with zod; the controller passes only typed, parsed data inward. Webhook payloads are validated after signature verification and before any state change.

```ts
export const CreateCheckoutBody = z.object({ creatorId: z.string().cuid() }).strict();
export type CreateCheckoutBody = z.infer<typeof CreateCheckoutBody>;
```

Prices, availability and eligibility are always re-read from the database; a client-supplied price is ignored.

### 4.5 Transactions, locking and the ledger

All ledger writes go through one `LedgerService.post()` implementing LLD Section 4.2. Do not write `LedgerEntry` rows from anywhere else.

```ts
async post(tx: Prisma.TransactionClient, input: LedgerPosting): Promise<LedgerResult> {
  const existing = await tx.ledgerTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) return { txId: existing.id, replayed: true };           // idempotent replay
  assertBalanced(input.entries);                                          // domain check: sums to zero
  const accountIds = [...new Set(input.entries.map(e => e.accountId))].sort(); // fixed lock order
  await tx.$queryRaw`SELECT id FROM "LedgerAccount" WHERE id = ANY(${accountIds}) ORDER BY id FOR UPDATE`;
  // verify preconditions in domain code, then insert the transaction and its entries
}
```

- **MUST** lock accounts in ascending id order; **MUST NOT** hold a transaction open across a network call to a provider.
- Call providers before or after the database transaction, and record the outcome with an idempotency key, never inside it.
- A race on the same key is resolved by the unique index: catch `P2002`, reload, return the existing result.

### 4.6 Idempotency

- Every POST that moves money or grants access requires an `Idempotency-Key` (LLD 8.5). Every webhook is deduplicated by `(provider, eventId)`.
- Every ledger transaction and every scheduled job has a deterministic key built from the originating object, for example `hold:{orderId}` or `grace:{subscriptionId}:{periodEnd}`.
- Job handlers MUST reload state and act only if state still calls for it. Running a handler twice MUST produce the same result as running it once.

### 4.7 Authorization

- Controllers declare required access with guards (`@RequireUser`, `@RequireCreator`, `@RequireAdminRole('FINANCE')`); services still check object-level access through policy functions such as `canViewPost`.
- Roles are loaded from the database per request, never read from a token claim. Entitlements are never cached across requests.

### 4.8 Comments and documentation

Comment the why, not the what. Link LLD sections or SRS ids (`FR-MEM-05`, `D-10`) next to non-obvious rules. Public service methods get a one-line doc comment stating preconditions and the error codes they throw.

## 5. Git workflow, migrations and CI gates

### 5.1 Branching and commits

- Trunk-based: `main` is always deployable. Work on short branches (`feat/membership-grace`, `fix/webhook-replay`), merged by squash after review.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `chore:`) and mention the LLD section or SRS id when relevant.
- Direct pushes to `main` are blocked. Every change goes through a pull request, even in a two-person team: the second pair of eyes is the cheapest bug filter on money code.

### 5.2 Pull request rules

- A PR SHOULD be under about 400 changed lines and do one thing. Split refactors from behavior changes.
- A PR touching ledger, entitlement, payment, webhook, auth, media access or admin code **MUST** have a test that fails without the change, plus a second reviewer's approval.
- The PR description states: what changed, which SRS or LLD item it implements, how it was tested, and any config or migration step.

### 5.3 Database migrations

1. Schema changes go through `prisma migrate dev --create-only`, are reviewed as SQL, and are committed with the code that needs them.
2. Changes to triggers, CHECKs and partial indexes live in the same migration chain as `constraints.sql`; never apply them by hand to any shared environment.
3. Migrations MUST be backward compatible with the previous app version (expand, deploy, then contract). Never drop or rename a column in the same release that stops using it.
4. Ledger and audit tables are append-only: no migration may rewrite their rows. Corrections are new reversing transactions.
5. CI runs `prisma migrate deploy` on an empty database and `prisma migrate diff` to prove the migration history matches `schema.prisma`.

### 5.4 CI gates (all MUST pass to merge)

| Gate | Check |
| --- | --- |
| 1. Static | `tsc --noEmit`, ESLint zero warnings, Prettier check, boundary rules |
| 2. Unit | Domain and service unit tests, with coverage thresholds from Section 6.7 |
| 3. Integration | Tests against a real PostgreSQL (Testcontainers), including ledger triggers and webhook replay |
| 4. Contract | Each adapter fake passes the shared adapter contract suite |
| 5. Migrations | Fresh deploy plus drift check |
| 6. API | OpenAPI document regenerates and matches committed types; breaking changes flagged |
| 7. Security | Dependency audit, secret scanning, license check |
| 8. Build | API, worker, web and mobile type-check and build |

Deployment: merge to `main` deploys to staging automatically; production is a manual promotion of the same artifact, after the staging smoke test and the reconciliation job report no mismatches.

## 6. Testing guide

### 6.1 Test pyramid

| Level | What it covers | Speed | Share of tests |
| --- | --- | --- | --- |
| Unit (domain) | State machines, posting rules, pricing, fee split, access policy | Milliseconds, no I/O | Most |
| Integration | Services plus a real PostgreSQL: ledger triggers, locking, webhooks, jobs, outbox | Seconds | Many for money paths |
| Contract | Every adapter implementation against one shared suite | Seconds | One suite per adapter |
| API / e2e | A few full flows through HTTP: join membership, view post, custom request | Tens of seconds | Few |
| Load | 1,000 concurrent users; 500-viewer live metering | Scheduled, pre-release | Per milestone |

### 6.2 Rules for every test

- Tests live next to the code (`*.spec.ts`); integration tests use `*.int.spec.ts` and run in a separate CI job.
- **MUST** use a real PostgreSQL via Testcontainers for anything touching the ledger, subscriptions, outbox, scheduler or constraints. A mocked database cannot prove a trigger works.
- **MUST** start each integration test from a clean schema state (truncate in a transaction or use a template database), never depend on test order.
- **MUST** inject the `Clock` and use fixed time; no `sleep`, no real timers for business rules. Advance the fake clock instead.
- **MUST** use provider fakes (`ADAPTER_MODE=fake`); tests never call a real provider.
- Name tests as behavior: `refunds held credits when creator misses the 48 hour reply window`.
- Each bug fix starts with a failing test that reproduces it.

### 6.3 Test data

Use builders (`aUser()`, `aCreator()`, `aSubscription({ status: 'PAST_DUE' })`) that create valid objects through the same services the app uses, so fixtures cannot drift from real invariants. No shared mutable fixtures.

### 6.4 Ledger tests (the highest priority)

Property tests with fast-check generate random sequences of events (top-up, hold, release, refund, meter tick, chargeback) and assert invariants after every step:

```ts
it('keeps the ledger balanced and protected balances non-negative', async () => {
  await fc.assert(fc.asyncProperty(arbitraryEventSequence(), async (events) => {
    const ctx = await freshLedger();
    for (const e of events) await ctx.apply(e).catch(ignoreDomainErrors);
    expect(await sumAllBalances(ctx)).toBe(0n);                 // every transaction sums to zero
    expect(await accountsBelowZero(ctx, PROTECTED_KINDS)).toEqual([]);
    expect(await balancesMatchEntries(ctx)).toBe(true);        // balance equals sum of entries
  }), { numRuns: 200 });
});
```

Also required as plain tests:

- Posting the same idempotency key twice creates one transaction and returns the first result.
- Two concurrent holds on one account never overdraw it (run with `Promise.all`).
- Direct `UPDATE` or `DELETE` on `LedgerEntry` fails (append-only trigger); an unbalanced transaction fails at commit.
- Promo credits are spent first and refunded in the original proportion.

### 6.5 State machine, webhook and job tests

- **State machines:** a table-driven test per machine covering every valid transition, plus a test that every invalid (state, event) pair is rejected with `INVALID_STATE`.
- **Webhooks:** replay the same event 3 times, deliver events out of order, send a bad signature, send a mismatched amount. Expected result: exactly one entitlement or credit grant, no state change on bad input.
- **Jobs:** run a handler twice; run it after the state already moved on (superseded job does nothing); crash a worker mid-job and confirm the sweeper returns it to `PENDING`; confirm backoff and `DEAD` after the retry limit.
- **Outbox:** kill the relay between dispatch and `publishedAt`; the event is delivered again and handlers are idempotent.
- **Time rules:** use the fake clock to test the 3-day grace period, 48-hour reply timeout, 72-hour approval window and 7-day referral hold at their exact boundaries.

### 6.6 Security and access tests

These map to the SRS acceptance criteria and MUST exist before Wave 1 ships:

- A visitor without entitlement requests a members-only post, its media URL, and a notification deep link: receives preview data only, never the original or a rendition.
- A signed URL replayed after expiry, or after the entitlement is revoked and refreshed, is rejected.
- Wrong-role access to every admin endpoint returns `FORBIDDEN`; every privileged admin action writes an `AuditLog` row.
- A creator cannot follow, subscribe to, book or buy from themselves; blocked users cannot message or view.
- A client-supplied price or role claim is ignored.

### 6.7 Coverage and quality thresholds

| Area | Minimum in CI |
| --- | --- |
| `packages/domain` | 95% lines and branches |
| Ledger, membership, payments, webhooks, access policy services | 90% lines, every branch of every state machine |
| Other services | 70% lines, with meaningful assertions |
| Controllers, DTOs, UI | Covered by API and e2e tests, no numeric gate |

Coverage is a floor, not a goal. Reviewers reject tests that assert nothing. Mutation testing (Stryker) SHOULD run nightly on `packages/domain` and the ledger service.

### 6.8 Template: integration test

```ts
describe('membership webhook', () => {
  let ctx: TestContext;                         // Testcontainers Postgres + fakes + fake clock
  beforeAll(async () => { ctx = await TestContext.start(); });
  afterAll(() => ctx.stop());
  beforeEach(() => ctx.reset());

  it('grants one entitlement and one ledger transaction when payment.succeeded is delivered twice', async () => {
    const { user, creator, payment } = await ctx.given.pendingMembershipPayment();
    const event = ctx.payments.fake.succeeded(payment.id);

    await ctx.post('/v1/webhooks/fakepay', event).expect(200);
    await ctx.post('/v1/webhooks/fakepay', event).expect(200);   // replay
    await ctx.workers.runDueJobs();

    expect(await ctx.db.entitlement.count({ where: { userId: user.id, creatorId: creator.id } })).toBe(1);
    expect(await ctx.db.ledgerTransaction.count({ where: { idempotencyKey: `membership:${payment.id}` } })).toBe(1);
  });
});
```

## 7. Logging, metrics and tracing

The aim is that for any payment, order or entitlement you can answer "what happened, in what order, and why" from logs alone, without ever exposing a secret or a user's private content. Alerts and thresholds come from LLD Section 14.1; this section says how code produces the signals.

### 7.1 Logger setup

Use one pino logger (via `nestjs-pino`) with structured JSON output. Every log line carries a request context set by middleware and propagated with `AsyncLocalStorage`, so deep service code never has to pass ids by hand.

```ts
LoggerModule.forRoot({
  pinoHttp: {
    level: process.env.LOG_LEVEL ?? 'info',
    genReqId: (req) => req.headers['x-request-id'] ?? randomUUID(),
    redact: { paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.token', '*.refreshToken', '*.signedUrl', '*.cardNumber'], censor: '[redacted]' },
    customProps: () => ({ service: 'api', env: process.env.APP_ENV, version: process.env.GIT_SHA }),
  },
});

// in a service: log events with ids as fields, not interpolated text
this.log.info({ event: 'ledger.posted', txId, idempotencyKey, refType: 'ORDER', refId: orderId, credits }, 'ledger transaction posted');
```

Workers use the same logger with `service: 'worker'` and add `jobId`, `jobType` and `attempt` to the context for every job run.

### 7.2 Standard fields

| Field | When present |
| --- | --- |
| `requestId`, `traceId` | Every line |
| `userId`, `adminId` | After authentication (ids only, never email or name) |
| `orderId`, `paymentId`, `subscriptionId`, `creatorId`, `eventId` | Whenever the line concerns that object |
| `idempotencyKey`, `txId` | Ledger and webhook lines |
| `jobId`, `jobType`, `attempt` | Worker lines |
| `event` | A stable dotted name such as `webhook.received`, `entitlement.granted`, `job.failed` |
| `durationMs` | Any call to a provider or a long query |

### 7.3 What to log, by level

| Level | Use for | Examples |
| --- | --- | --- |
| ERROR | Something failed and a person or alert should act | Reconciliation mismatch, job moved to `DEAD`, webhook processing failed after retries, safety-scan error |
| WARN | Unexpected but handled | Provider timeout that was retried, webhook with bad signature, invalid state transition attempt, rate limit hit |
| INFO | One line per significant business event | Webhook received and processed, entitlement granted or revoked, ledger posted, order state change, payout run, admin action, feature flag change |
| DEBUG | Developer detail, off in production by default | Query timings, adapter request shapes (redacted) |

Rules: expected domain errors such as `INSUFFICIENT_CREDITS` are INFO or DEBUG, never ERROR. One failure is logged once, at the layer that handles it; do not log and rethrow at every layer.

### 7.4 What must never be logged

- Passwords, tokens, refresh tokens, API keys, webhook secrets, TOTP secrets.
- Signed URLs and storage keys of protected media.
- Card or bank details, ID documents, liveness images, provider verification payloads.
- Message bodies, custom request briefs, meet notes, precise visitor location.
- Full request or response bodies. Log ids and sizes, not content.

A unit test MUST assert that the redaction config removes the listed paths, and a CI secret scan MUST run on the repo and test logs.

### 7.5 Audit events versus logs

Logs are for operators and can be sampled or expire. **Audit records are data**: every privileged admin action writes an `AuditLog` row in the same transaction as the change (LLD 8.3), and every order transition writes an `OrderEvent`. Never rely on a log line as the record of a financial or moderation decision.

### 7.6 Metrics and tracing

- Emit metrics through one `Metrics` service so names stay consistent: `http_request_duration_seconds`, `webhook_backlog_age_seconds`, `outbox_lag_seconds`, `jobs_dead_total`, `entitlement_grant_latency_seconds`, `ledger_reconcile_mismatch_total`, `disputes_opened_total`, `media_processing_seconds`, `live_metering_discrepancy_total`.
- Keep label cardinality low: never use `userId`, `orderId` or raw URLs as labels. Use route templates and enums.
- OpenTelemetry traces cover HTTP requests, Prisma queries, adapter calls and job runs; the trace id is copied into every log line so a log search jumps to the trace.
- Each alert in LLD 14.1 has an owner and a runbook link in the repo (`docs/runbooks/`); an alert without a runbook is not allowed to page.

### 7.7 Client logging

Mobile and web report crashes and errors to an error tracker with a user id only after consent, never message content or tokens. Client logs never include signed media URLs.

## 8. Security and secrets checklist

These are the developer-facing rules that implement SRS NFR-SEC and the LLD trust boundaries. Each is checked in code review.

**Secrets and config**

- No secret in the repo, a mobile bundle, a web bundle or a log. Secrets come from the cloud secrets manager; `.env.example` lists names only.
- Provider keys, webhook secrets and signing keys are separate per environment. Rotating any of them is a documented, tested procedure.
- The mobile app and dashboards hold no payment provider secret and no privileged backend credential (SRS C-01).

**Input and output**

- Every endpoint validates input with zod. Unknown fields are rejected on write endpoints (`.strict()`).
- Only parameterized queries; `$queryRaw` takes tagged templates only. No dynamic SQL built from user input.
- Webhooks: verify the signature on the raw body first, then deduplicate, then process. Never trust a client success page.
- Uploads: validate real file type by content, enforce size and duration limits, strip metadata, and serve only generated renditions.

**Authentication and authorization**

- Passwords hashed with argon2id; refresh tokens stored hashed, rotated on use, revoked on reuse.
- Admin routes live on the separate ingress, require TOTP MFA, use a separate signing key and cookie session.
- Every protected action is authorized on the server by current status, capability and entitlement, never by a client claim. Object-level checks (`canViewPost`, order participation) are mandatory, not optional.
- Rate limits from LLD 8.4 are applied through one guard; new endpoints MUST declare a limit.

**Data protection**

- Protected originals stay in private storage; signed URLs are short-lived (about 5 minutes) and re-issued only after an access check.
- Encrypt data at rest and in transit. TOTP secrets and provider tokens are encrypted at the application level.
- Collect only the location precision the feature needs: creator city and region, optional coarse visitor city. No precise GPS is stored.
- Retention and deletion follow the policy once O-07 is decided; until then, soft-delete user content and never delete ledger, payment, dispute or audit rows.

**Dependencies and supply chain**

- Lockfile committed; dependency audit and secret scan run in CI; new dependencies need a one-line justification in the PR.
- Pin GitHub Actions and container images by version or digest.

**Compliance gates (not code, but code must respect them)**

- Adult-oriented content, payments, age verification, app-store policy and offline meetings are release gates pending legal review (SRS C-04, O-01). Feature flags and region flags MUST default to off for anything gated.
- Registration requires the 18+ confirmation; creators complete identity verification and payout KYC before paid publishing or payout.

## 9. Definition of done and M0 setup checklist

### 9.1 Definition of done (every feature)

- [ ] Behavior matches the SRS requirement id and LLD section named in the PR.
- [ ] Input validated; errors use stable `DomainError` codes; no client-trusted price, role or access claim.
- [ ] Money or access change runs in one transaction with ledger rows, jobs and outbox event, and is idempotent.
- [ ] Tests added: unit for domain logic, integration for anything touching PostgreSQL, security tests for access paths.
- [ ] Logs added at INFO for the business event, with ids and no sensitive data; metric added if the LLD lists one.
- [ ] Authorization checked at route and object level; audit row written for admin actions.
- [ ] Migration reviewed as SQL and backward compatible; `schema.prisma` and `constraints.sql` updated together.
- [ ] OpenAPI types regenerated; docs and runbook updated if behavior or alerts changed.
- [ ] CI green; second reviewer approved if the PR touches ledger, entitlement, payment, webhook, auth, media access or admin code.

### 9.2 M0 foundation checklist (before any feature code)

This is the first milestone from LLD Section 15. Exit criterion: jobs survive worker restarts, and replayed requests are idempotent.

| # | Task | Done when |
| --- | --- | --- |
| 1 | Monorepo, pnpm workspaces, TypeScript strict config, shared tsconfig | `pnpm build` passes in a clean clone |
| 2 | ESLint with boundary rules, Prettier, Husky, commit lint | A deliberate layer violation fails lint |
| 3 | CI pipeline with the eight gates from Section 5.4 | A PR runs all gates |
| 4 | `docker compose` for PostgreSQL, Redis, MinIO; seed script | `pnpm db:migrate && pnpm db:seed` works locally |
| 5 | Apply `schema.prisma` and `constraints.sql` as the first migration; drift check | Migration deploys on an empty database; diff is clean |
| 6 | `Clock`, config validation (zod), `DomainError`, global error filter | Boot fails on bad config; errors return problem+json |
| 7 | Logger, request context, redaction, metrics service, OpenTelemetry wiring | Every log line has `requestId`; redaction test passes |
| 8 | Test harness: Testcontainers, `TestContext`, builders, fake clock | One sample integration test passes in CI |
| 9 | `LedgerService.post()` with idempotency and locking, plus the Section 6.4 property test | Property test green; concurrent holds never overdraw |
| 10 | Outbox relay and scheduler with `SKIP LOCKED`, backoff, stuck-job sweeper | Killing a worker mid-job loses nothing |
| 11 | Idempotency middleware and webhook intake pipeline with a fake provider | Replayed webhook creates one record |
| 12 | Adapter interfaces, fakes and contract test suite | Fakes pass the contract suite |
| 13 | Runbook folder and first alerts (webhook backlog, outbox lag, `DEAD` jobs, ledger mismatch) | Each alert links to a runbook |

### 9.3 Open items for this guide

- Confirm Vitest or Jest, and the observability vendor, so setup commands and exporters can be fixed.
- Confirm the coverage thresholds in Section 6.7 and the two-reviewer rule, given a two-person team (suggestion: the second reviewer can be an automated check plus a self-review checklist for non-money code).
- Decide the hosting provider and secrets manager (HLD open item) to finish the deployment and rotation runbooks.
- Add vendor-specific adapter notes once payment, verification, real-time and push providers are chosen (O-02, O-05).
