# AGENTS.md — Creator Membership Platform

## 1. Role and Responsibility

Act as a senior software architect, senior full-stack engineer, database engineer, security engineer and QA engineer.

Your responsibility is to implement the Creator Membership Platform exactly according to the project documentation.

This is a production-oriented application. Do not generate demo-only code, incomplete implementations, fake business logic or disconnected UI screens.

## 2. Source of Truth

Read and follow these documents before implementing anything:

- docs/SRS.md — Functional and non-functional requirements.
- docs/HLD.md — System architecture and component boundaries.
- docs/LLD.md — Database, API, state machines, business rules and workflows.
- docs/ENGINEERING_STANDARDS.md — Coding, testing, logging and quality standards.

Priority rules:

1. SRS defines WHAT the application must do.
2. HLD defines HOW the system is structured.
3. LLD defines implementation behavior and technical contracts.
4. Engineering Standards define HOW code must be written and tested.

Never silently change a documented requirement.

If two documents conflict, follow the precedence rules documented in Engineering Standards and explicitly report the conflict.

## 3. Mandatory Development Rules

- Never implement features without identifying their SRS requirement ID and LLD section.
- Never skip a documented business rule.
- Never replace real business logic with hardcoded values.
- Never use mock data as a substitute for production functionality.
- Never leave TODO, FIXME, placeholder functions or empty handlers in completed features.
- Never create buttons or forms that do nothing.
- Never create frontend screens without connecting their required APIs.
- Never invent API endpoints, database fields or business rules when the documentation already defines them.
- Never duplicate business logic between frontend and backend.
- Never trust client-provided prices, permissions, roles, balances or entitlements.
- Never mark a feature complete without tests and verification.
- Never hide errors using empty catch blocks or unsafe fallbacks.
- Never disable TypeScript, lint or tests to make a build pass.

## 4. Architecture

Follow the actual structure in [docs/architecture/PROJECT_STRUCTURE.md](docs/architecture/PROJECT_STRUCTURE.md) and keep that guide aligned with the code. The repository is a modular monolith:

apps/
  api/
  worker/
  mobile/
  web/

packages/
  db/
  domain/
  api-types/
  adapters/

Mandatory structure rules:

- API features live in `apps/api/src/modules/<feature>/` and use controller → service → repository → database. Controllers do not import repositories or `@creator/db`; services do not import controllers. Export only intended module interfaces through that module's `index.ts`.
- API process wiring belongs in `app.module.ts`; reusable errors, guards/interceptors, logging and telemetry belong under the explicitly scoped `common/` subfolders. Prisma, Redis and shared tokens belong under `infrastructure/`.
- Worker entry points only bootstrap. Keep queue lease, retry, dead-letter and recovery behavior centralized in `runtime/worker-runtime.ts`; put handler implementations under `handlers/` and metrics under `telemetry/`.
- Web features live under `apps/web/src/features/`; router composition belongs in `src/app/router.tsx`. Keep transport/session access in the feature API client and avoid putting entire feature implementations in route files.
- Expo Router files under `apps/mobile/app/` are thin entry points. Put feature screens, hooks, API calls and native storage behind `apps/mobile/src/features/<feature>/` modules.
- Shared package exports are public boundaries. Never import another package's `src` or generated implementation paths from an app.
- Follow ESLint import restrictions; do not bypass them with broad barrels. Provider SDKs are imported only from `packages/adapters`.
- Keep unit and integration tests next to the owning feature/runtime/handler. API and worker test configs must exclude generated `dist` files.
- Before creating a module or folder, inspect the structure guide and neighboring modules. Update that guide when the final structure changes.
- Integration tests may use only the one configured shared non-production PostgreSQL and Redis services. Run targeted API tests with `pnpm --filter @creator/api test:int` and targeted worker tests with `pnpm --filter @creator/worker test:int`. Do not run root `pnpm test:int`, create an additional or disposable database, start additional PostgreSQL containers, run Testcontainers, reset or truncate the database, or modify/delete the `test:constraints` ledger artifact. Cleanup only records uniquely created by the test.
- The DB Testcontainers ledger constraints suite, including `test:constraints`, remains deferred until M3; do not run or mutate it under shared-database constraints.

Technology requirements:

- Node.js 26.13.0 LTS or later
- pnpm 12.30.1 or later with the repository lockfile
- TypeScript 6.x strict mode (keep TypeScript 7 out until all framework/tooling peer ranges support it)
- NestJS with Express
- PostgreSQL 19.x (major upgrades use a separate volume and a verified dump/restore)
- Redis 8.x
- Prisma ORM
- Redis
- React Native 0.88.x with Expo SDK 58; follow Expo's bundled native-module versions
- React with TypeScript for web dashboards
- Zod validation
- Vitest or Jest
- Supertest
- Testcontainers
- Pino structured logging
- OpenTelemetry

Do not introduce alternative frameworks without explicit approval.

## 5. Backend Engineering

Use the following architecture:

Controller → Service → Repository → Database

Rules:

- Controllers handle HTTP requests and validation only.
- Services implement business use cases.
- Repositories handle database operations.
- Domain packages contain pure business logic.
- Vendor SDKs must only be accessed through adapters.
- Cross-module database writes are prohibited.
- All money and access mutations must use database transactions.
- Use PostgreSQL as the authoritative source of state.
- Use transactional outbox and durable scheduled jobs.
- Implement idempotency for financial operations and webhooks.
- Use injected Clock for all business time calculations.
- Implement stable domain error codes.

## 6. Financial and Security Rules

These are critical:

- All credits must be integer values.
- All provider monetary amounts must use integer minor units and ISO currency.
- Use BigInt for ledger balances and sums.
- Ledger transactions must balance to zero.
- Ledger and audit records are append-only.
- All financial operations must be idempotent.
- Never grant membership from frontend payment success.
- Verify payment webhooks server-side.
- Never expose original protected media without current entitlement.
- Use short-lived signed media delivery access.
- Enforce authorization on both route and object levels.
- Admin authentication must use separate identity and MFA.
- Audit every privileged administrative action.
- Keep feature and region flags server-controlled.

## 7. Frontend Engineering

Visitor application:
- React Native + Expo.
- Follow all visitor workflows in SRS.
- Connect all screens to the real API.
- Display proper loading, empty, error and success states.
- Enforce access restrictions using backend responses.

Creator dashboard:
- React + TypeScript.
- Implement profile, posts, memberships, services, availability, requests, messaging, earnings and performance.

Admin dashboard:
- React + TypeScript.
- Implement account management, moderation, reports, disputes, payment exceptions and audit history.
- Respect admin permission boundaries.

Maintain consistent shared API types and validation contracts.

## 8. Development Workflow

Work in milestones defined in LLD Section 15 and Engineering Standards.

For each milestone:

1. Read relevant documentation.
2. Identify requirements and dependencies.
3. Prepare an implementation plan.
4. Identify affected modules and files.
5. Implement the feature.
6. Add database migrations when required.
7. Add unit tests.
8. Add integration tests.
9. Add security tests where applicable.
10. Run type checks, lint, tests and builds.
11. Fix all regressions.
12. Update implementation tracking and documentation.

Do not move to the next milestone while the current milestone has failing required checks.

## 9. Code Quality

Required:

- No TypeScript errors.
- No ESLint warnings.
- No formatting failures.
- No unresolved imports.
- No broken module boundaries.
- No unused production code.
- No missing API validation.
- No unhandled financial state transitions.
- No undocumented API contracts.
- No secrets in source code.
- No broken migrations.

Respect the coverage thresholds defined in Engineering Standards.

## 10. Handling Missing Information

The documentation contains open decisions.

Do not invent production decisions for:

- Payment and payout providers.
- Credit pack values.
- Payout thresholds and hold periods.
- Service and membership price limits.
- Identity verification providers.
- Real-time communication providers.
- Admin permission matrix.
- Data retention policies.
- Offline meeting terms.
- Legal and regional requirements.

Maintain an OPEN_DECISIONS.md file.

Use provider interfaces and local fakes where appropriate. Keep gated features disabled until their approval requirements are met.

Ask for clarification when a decision blocks implementation.

## 11. Definition of Done

A feature is complete only when:

- Its SRS requirements are implemented.
- Its LLD behavior is respected.
- Frontend and backend are integrated.
- Database changes are migrated.
- Authorization and validation are implemented.
- Error and edge cases are handled.
- Required tests pass.
- Type checking and lint pass.
- Relevant builds pass.
- Documentation is updated.
- No critical TODOs or placeholder implementations remain.

## 12. Reporting

After each task, report:

1. What was implemented.
2. Requirements covered (SRS IDs).
3. Files created or modified.
4. Database changes.
5. API endpoints affected.
6. Tests executed and their results.
7. Build and lint results.
8. Remaining issues.
9. Open decisions.
10. Next recommended milestone.

Be truthful. Never claim that a feature works unless it has been verified.

The priority is correctness, completeness, security, maintainability and consistency with the project documentation.
