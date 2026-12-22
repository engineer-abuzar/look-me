# Project Structure and Architecture

This repository is a pnpm modular monolith. The API owns HTTP, authentication, validation, and application use cases. PostgreSQL is authoritative; the worker owns asynchronous processing. Web and mobile are clients of the shared API contracts. Provider integrations stay behind `packages/adapters` interfaces.

## Dependency direction

```mermaid
flowchart LR
  Web[Web features] --> Contracts[API contracts]
  Mobile[Mobile features] --> Contracts
  API[API modules] --> Domain[Domain rules]
  API --> DB[Database package]
  Worker[Worker runtime and handlers] --> Domain
  Worker --> DB
  API --> Adapters[Adapter interfaces]
  Worker --> Adapters
```

`packages/domain` remains framework and infrastructure independent. Repositories are the API/worker boundary to persistence. Controllers do not import database code or repositories. Frontends consume `@creator/api-types` and frontend libraries only.

## Applications

### API (`apps/api/src`)

```text
app.module.ts
main.ts
config.ts
config.spec.ts
generate-openapi.ts
health.controller.ts
app.int.spec.ts
common/
  errors/domain-error.filter.ts
  idempotency/idempotency.decorator.ts
  idempotency/idempotency.interceptor.ts
  logging/redaction.ts
  logging/redaction.spec.ts
  telemetry/http-metrics.interceptor.ts
  telemetry/observability.ts
  telemetry/observability.spec.ts
infrastructure/
  clock.token.ts
  redis.token.ts
  infrastructure.module.ts
modules/
  auth/
    index.ts
    auth.module.ts
    auth.controller.ts
    auth.guard.ts
    auth.service.ts
    auth.repository.ts
    auth.int.spec.ts
  admin-auth/
    index.ts
    admin-auth.module.ts
    admin-auth.controller.ts
    admin-auth.guard.ts
    admin-auth.service.ts
    admin-auth.repository.ts
    admin-totp.ts
    admin-auth.int.spec.ts
    admin-totp.spec.ts
    admin-provisioning.ts
    provision-admin.ts
  creator/
    index.ts
    creator.module.ts
    creator.controller.ts
    creator.service.ts
    creator.repository.ts
    creator.int.spec.ts
  content/
    index.ts
    content.module.ts
    content.controller.ts
    content.service.ts
    content.repository.ts
    content.int.spec.ts
```

`main.ts` bootstraps Nest and process-level telemetry. `AppModule` composes health, infrastructure, user auth, administrator auth, creator onboarding, content, logging, and global interceptors. `InfrastructureModule` owns shared Prisma, Redis, Clock, and database idempotency providers. Each feature module owns its controller/service/repository and exports only the module entry point. Authentication request/response schemas stay in `packages/api-types` because they are public client contracts. Administrator authentication uses the separate `AdminUser` and `AdminSession` records; its guard trusts only the signed HTTP-only cookie and loads current administrator status from PostgreSQL. Content currently implements the public text-post slice; member-only, media and signed-delivery behavior remain separate gated work.

### Worker (`apps/worker/src`)

```text
main.ts
restart-test-worker.ts
worker.restart.int.spec.ts
runtime/
  types.ts
  worker-runtime.ts
  worker-runtime.int.spec.ts
handlers/
  webhooks.ts
  webhooks.int.spec.ts
telemetry/
  observability.ts
  observability.spec.ts
  worker-metrics.ts
```

`main.ts` creates process dependencies and runs the polling loop. `WorkerRuntime` remains the single owner of queue leasing, handler dispatch, retries, dead-lettering, and recovery so those guarantees are not scattered. Handler contracts are explicit in `runtime/types.ts`; webhook intake is a focused handler module. No real provider handlers are registered yet. Unsupported types remain visible and are safely marked terminal by the existing runtime.

### Web (`apps/web/src`)

```text
app/
  layout.tsx
  page.tsx
  loading.tsx
  error.tsx
  not-found.tsx
  login/page.tsx
  register/page.tsx
  account/page.tsx
  creator/onboarding/page.tsx
  admin/login/page.tsx
  admin/page.tsx
features/auth/
  auth-shell.tsx
  auth-shell-view.tsx
  hooks/use-browser-session.ts
  auth-shell.css
  auth-shell.spec.tsx
  api/auth-client.ts
  api/auth-client.spec.ts
features/admin-auth/
  admin-login-screen.tsx
  admin-protected-screen.tsx
  hooks/use-admin-session.ts
  api/admin-auth-client.ts
  api/admin-auth-client.spec.ts
features/creator-onboarding/
  creator-onboarding-screen.tsx
  creator-onboarding-view.tsx
  creator-onboarding.css
  creator-onboarding.spec.tsx
  api/creator-api.ts
  api/creator-api.spec.ts
```

The web app is built with Next.js 16 App Router. Route files compose thin feature components; browser session restoration remains in the auth feature and must not run during server rendering. The Next.js process does not access the database or NestJS internals.

The app entry mounts the router. `app/router.tsx` composes the auth shell and `/creator/onboarding` route; the onboarding feature calls the authenticated `/v1/me/creator` API through its feature client. API transport and tab-scoped session storage live in the auth API client. Keep route composition in `app/router.tsx`.

### Mobile (`apps/mobile`)

```text
app/
  _layout.tsx
  index.tsx
src/features/auth/
  api/auth-api.ts
  hooks/use-auth-session.ts
  screens/auth-screen.tsx
  storage/session-storage.ts
```

Expo Router files are entry points only. `AuthScreen` composes the auth feature hook; request/error handling is in `api/auth-api.ts`; SecureStore access is isolated in `storage/session-storage.ts`. Platform-only dependencies must remain behind mobile feature or storage modules.

## Shared packages

- `packages/domain`: pure domain errors, clock abstraction, ledger invariants and calculations, plus the reusable paid-feature creator eligibility policy. No framework, DB, filesystem, network, uncontrolled time, or randomness.
- `packages/db`: Prisma schema/client, migrations, database client, ledger/idempotency persistence, database fixtures and DB integration tests. Its package root is the supported database interface; generated Prisma implementation files are private.
- `packages/api-types`: Zod request/response contracts shared by clients and API, with inferred TypeScript types.
- `packages/adapters`: provider-neutral interfaces and fakes. Add vendor SDKs only here and expose stable interfaces to app code.

Package entry points are defined by each `package.json` export map. Do not import another package's `src` or generated internals from an application.

## Import rules enforced by ESLint

The root ESLint config uses `no-restricted-imports` to enforce these rules:

- Domain files cannot import Prisma, Nest, Redis, filesystem/network primitives, `Date.now()`, or `Math.random()`.
- API controllers cannot import `@creator/db` or repository implementations; API services cannot import controllers.
- Web and mobile cannot import DB, domain, adapter, Nest, API/worker, or package implementation paths.
- Worker cannot import API or frontend modules, React, or Expo.
- The configured provider SDK families (AWS, Stripe, Twilio, SendGrid, Firebase Admin, and LiveKit) are rejected in API, worker, web, and mobile; adapters are the only allowed integration boundary. Add a reviewed provider's package names to this restriction when selecting it.

Keep cross-feature imports on explicit exported interfaces. Do not add broad root barrels. Layer restrictions make reverse module dependencies fail lint; inspect changes for file-level import cycles during review.

## Tests and naming

Use kebab-case implementation filenames. Keep tests beside the behavior they exercise: `*.spec.ts(x)` for unit/UI tests and `*.int.spec.ts` for integration tests. API and worker Vitest configs include source tests and exclude generated `dist` output, preventing stale build copies from running twice. API/worker database integration tests require the configured project PostgreSQL and Redis; the Testcontainers ledger suite remains separate and is not run by the API/worker scripts. Mobile currently has no Vitest test files; verify native behavior through Expo export and manual/device checks.

Use focused test commands instead of the root `pnpm test:int` integration command:

- API integration: `pnpm --filter @creator/api test:int`
- Worker integration: `pnpm --filter @creator/worker test:int`
- Unit tests: `pnpm test:unit`
- Shared database ledger project test, if explicitly authorized: `pnpm --filter @creator/db test:project-int`

Do not run `pnpm test:int` from the repository root; it includes the deferred Testcontainers-based DB ledger constraints suite, and it does not belong in the current shared-database verification workflow.

When a configured project PostgreSQL and Redis are used, both may be shared non-production services only. Do not create an additional or disposable database, start additional PostgreSQL containers, run Testcontainers, reset or clean the database, use `TRUNCATE`, or delete or modify the documented `test:constraints` ledger artifact. Integration-test cleanup may remove only uniquely identified records created by that test.

The five-test package DB `test:int` ledger constraints suite remains deferred until before M3. Export `.env` variables before commands that need `DATABASE_URL` because the development scripts do not automatically source the root `.env`. Do not reset the project database or run destructive cleanup as part of verification.

## Adding a feature

1. Map the feature to an SRS requirement and LLD section.
2. Identify the owning application and shared package contracts.
3. Inspect existing feature modules and public interfaces before creating code.
4. Add API controller/service/repository within one Nest module; export only intended interfaces.
5. Keep web/mobile route files thin and use the feature API client and shared contracts.
6. For background work, register a typed, retry-safe handler through the worker runtime; do not bypass centralized leasing/retry behavior.
7. Put vendor-specific code behind adapter interfaces.
8. Add colocated tests and update implementation status/plan. Add migrations only for an approved schema change.
9. Run lint and typecheck early, then relevant regressions and repository quality gates. Document exact blocked checks.
