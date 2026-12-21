# Technology Stack Upgrade Plan

**Audit date:** 2026-12-18  
**Scope:** Controlled M0 technology upgrades only. No product features or M1 work.

## Current execution state (2026-12-18)

The stack and lockfile updates are implemented. Frozen install, typecheck, lint, formatting, unit/integration tests, build, Prisma schema/migration/drift checks, Expo compatibility/export checks and OpenAPI gate passed locally on Node 22.23.5 with pnpm 12.30.1. The selected Node 26.13.0 runtime has not been locally verified. PostgreSQL 16 was backed up and restored in isolation to PostgreSQL 19; the original volume is preserved, and the PostgreSQL 19 Compose service is healthy. Starting PostgreSQL and Redis together hit a host port 6379 conflict. The Debian 13 MinIO image and temporary health check passed; the CI Go 1.27.5 source rebuild remains unverified. The production audit has two moderate transitive Expo `minimatch` advisories; a broad Gitleaks scan was interrupted after 6m17s with 96 untriaged findings in ignored/generated content, while tracked/unignored files and two commits of Git history passed. No override was applied. Hosted CI/cloud verification was not performed. See `TECH_STACK_COMPATIBILITY.md` for exact versions and evidence.

## Principles

- Preserve the current four-app/five-package pnpm workspace, source code, tests, Prisma schema, migration history, and the user's existing `.gitignore` edit.
- Upgrade in the groups below. Resolve peer and runtime compatibility before moving to the next group; do not force peers or install prerelease packages.
- Keep Prisma ORM on the latest stable 7.x line. Prisma ORM 8 is a release candidate as of this audit and fails the stable-only requirement.
- Keep the mobile React/RN pair on Expo's SDK 58 compatibility matrix (React 19.3.0, React Native 0.88.0); web React/React DOM may use 19.3.1 in its isolated workspace.
- PostgreSQL major upgrade must use a verified logical backup and restore into a distinct PostgreSQL 19 data volume. Never attach PostgreSQL 16's data directory to PostgreSQL 19 and never reset/delete the existing volume.

## Target choices discovered from official release information

| Area                                 | Target                                                                | Decision                                                                                                                                                                                                                                                |
| ------------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js                              | 26.13.0 LTS                                                           | Meets Expo SDK 58's Node 22.13+ minimum and Nest 12 CLI requirements. The local runtime remains Node 22.23.5; run the final gate on Node 26.13.0.                                                                                                       |
| pnpm                                 | 12.30.1 stable                                                        | npm `latest` at audit time. Workspace install and lockfile migration must be verified.                                                                                                                                                                  |
| TypeScript                           | 6.0.3 stable                                                          | Nest 12 migration currently documents TypeScript 6 compatibility. TypeScript 7 is newer but not selected until framework peer support is verified.                                                                                                      |
| NestJS common/core/platform/testing  | 12.7.2                                                                | Stable, matching package line. Review ESM/runtime and lifecycle behavior.                                                                                                                                                                               |
| Nest CLI                             | 12.0.15                                                               | Latest stable 12.x CLI selected; use Node 26 LTS and review config changes.                                                                                                                                                                             |
| Nest Swagger                         | 12.1.3                                                                | Latest stable with Nest 12 peer line.                                                                                                                                                                                                                   |
| NestJS Pino integration              | nestjs-pino 5.3.2; Pino 10; pino-http 11                              | Official compatibility table supports Nest 12.0.2+, Node 22.12+, Pino 10 and pino-http 11.                                                                                                                                                              |
| Prisma CLI/client/adapter            | latest stable Prisma 7.x, mutually aligned                            | Prisma 8 remains RC; preserve Prisma 7 schema/migrate workflow. Exact latest 7.x versions and PG19 behavior require registry/CI verification.                                                                                                           |
| Web React / React DOM                | 19.3.1                                                                | Explicit target. Keep versions aligned in the web workspace.                                                                                                                                                                                            |
| React Router                         | 8.5.5                                                                 | Latest stable 8.5.x is published as `react-router`; npm's `react-router-dom` remains v7. Use the v8 package and browser exports after verifying the current route API.                                                                                  |
| Vite                                 | 8.4.4                                                                 | Latest stable compatible version identified on npm; requires Node 20.19+ or 22.12+, met by target Node 26.                                                                                                                                              |
| Expo                                 | 58.1.4                                                                | Stable SDK 58 release identified on npm. Use Expo's installer/checker for all SDK-managed native packages.                                                                                                                                              |
| Expo Router                          | SDK 58 recommended line `~58.1.1`                                     | Use the current official SDK 58 recommendation and Expo's compatibility checker.                                                                                                                                                                        |
| Mobile React / React Native / RN Web | React 19.3.0 / RN 0.88.2 / RN Web 0.21.4                              | Expo's SDK 58 compatibility matrix and bundled patch versions. Do not substitute standalone React Native 0.89.                                                                                                                                          |
| PostgreSQL                           | 19.0                                                                  | PostgreSQL 19 is released; 19.0 is the available stable 19.x patch at audit time. Requires copy/dump/restore to a new volume.                                                                                                                           |
| Redis                                | 8.12.2                                                                | Latest stable Redis 8 release identified; validate ioredis commands and CI/service image.                                                                                                                                                               |
| MinIO                                | Keep official Community source release `RELEASE.2025-10-15T17-29-55Z` | Upstream repository was archived in April 2026 and Community Edition is source-only; no newer maintained release exists. Keep the last verified release and record this as an upstream blocker. Do not substitute commercial AIStor without a decision. |
| Go build tool (MinIO)                | 1.27.5                                                                | Latest stable Go 1.27 patch as of 2026-12-18; verify archived MinIO source still builds before accepting.                                                                                                                                               |

Direct and transitive packages were advanced by compatibility group using stable releases only. Exact resolved versions, peer results, audit findings and verification evidence are recorded in `TECH_STACK_COMPATIBILITY.md`.

## Migration sequence

### 0. Baseline and safety

1. Preserve the current tree and record the current branch, commits, and existing changes.
2. Confirm exact manifests, lockfile, runtime/config files, tests, CI, Prisma schema, and migration history.
3. Inspect the stopped PostgreSQL 16 container and its volume without starting or modifying it.
4. Make a read-only copy of the PostgreSQL 16 volume, start PostgreSQL 16 only against that copy, create a logical dump, and verify a restore in a separate PostgreSQL 19 database/volume. Keep the original volume untouched.
5. If backup, restore, or PG19 compatibility cannot be verified, stop the database version change and report the blocker.

### A. Runtime and workspace

1. Update Node engine and CI/runtime pin to Node 26 LTS and pnpm pin to 12.30.1.
2. Upgrade TypeScript to the latest stable version accepted by Nest 12 and the current ESLint/Expo toolchain.
3. Install with the existing lockfile frozen first, then make controlled manifest changes and regenerate the lockfile.
4. Check workspace resolution and peer warnings before backend changes.

### B. Backend and database client

1. Upgrade Nest core packages together, including the Express platform adapter and CLI; align Swagger/testing companion packages by peer metadata.
2. Upgrade Express, Zod, Pino, ioredis and OpenTelemetry packages within compatible stable releases.
3. Upgrade Prisma CLI, client and PostgreSQL adapter together on the latest stable Prisma 7 line; regenerate the existing generated client without changing schema/migrations.
4. Check Prisma migration drift and run ledger/idempotency/outbox/scheduler/webhook integration tests against PostgreSQL 19.
5. Fix confirmed runtime or ESM/compiler migration issues before continuing.

### C. Web

1. Upgrade web React and React DOM to 19.3.1.
2. Upgrade React Router DOM to stable 8.5.x and Vite/plugin tooling to latest compatible stable versions.
3. Run web route unit tests, typecheck and production build.

### D. Mobile

1. Upgrade one Expo SDK step at a time, SDK 55 to 56 to 57 to 58, applying official changelogs and migration guidance.
2. Use `expo install --fix`/`expo install --check` for SDK-managed dependencies after each step; do not hand-force native package versions.
3. Finish on the SDK 58 compatibility matrix: React 19.3.0, RN 0.88.0, RN Web 0.21.0, SDK-compatible Expo Router.
4. Run compatibility checks and iOS/Android exports; inspect native module/config-plugin warnings.

### E. Infrastructure and CI

1. Update Compose and CI PostgreSQL/Redis services to the verified target tags; use a new PostgreSQL volume name for major-version separation.
2. Pin MinIO source to an immutable current stable upstream revision and keep the existing source-build approach.
3. Update GitHub Actions actions and security scanner only to verified stable releases.
4. Validate Compose and CI YAML; do not claim hosted CI without an actual hosted run.

### F. Remaining dependencies/security

1. Update all remaining direct dependencies in small groups and allow lockfile transitive updates only when peer/runtime-compatible.
2. Run production dependency and license audits; remediate compatible findings, record unresolved advisories with package paths and severity.
3. Recheck that no override suppresses a peer/security issue.

## Verification gates

After every group: frozen install, inspect peer warnings, run relevant tests/typecheck/build. Final gate: exact Node/pnpm versions; all lockfile resolutions; Expo SDK compatibility check; Prisma generate/validate/drift; typecheck; lint; format; unit and integration tests; build; production dependency and license audits; Compose validation; API/worker startup; web production build; Expo iOS/Android exports; and CI workflow parse.

The complete M0 check set must pass before M0 can be closed. Hosted CI/cloud status is recorded separately. Do not begin M1.

## Database rollback

- Keep the PostgreSQL 16 volume and verified logical dump intact.
- Point rollback Compose configuration at the old PostgreSQL 16 image and old volume; do not attempt to run that volume under PostgreSQL 19.
- If the PostgreSQL 19 restore or application verification fails, stop the new service, retain the PG19 test volume for diagnosis, and use the unchanged PG16 volume for rollback.
- No existing volume is to be removed as part of this task.
