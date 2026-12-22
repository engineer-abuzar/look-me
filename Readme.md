
Creator Membership Platform

## Local M0 setup

Prerequisites: Node.js 26.13.0 LTS, pnpm 12.30.1, and Docker with Compose.

```sh
corepack enable
corepack prepare pnpm@12.30.1 --activate
pnpm install
docker compose up -d postgres redis minio
pnpm db:generate
pnpm db:migrate
pnpm db:seed
set -a
. ./.env
set +a
pnpm dev
```

The API and worker scripts do not load `.env` automatically. Export its values in the terminal before starting them, as shown above. Keep `.env` at the repository root and do not commit it.

PostgreSQL: `localhost:5432`  
Redis: `localhost:6379`  
MinIO API: `localhost:9000`  
MinIO console: `localhost:9001`

## User registration and sign-in (M1)

The API requires `AUTH_ACCESS_TOKEN_SECRET` to be set to at least 32 random bytes. Keep it in the local `.env` file or deployment secret manager; never commit it. When deployed behind a trusted reverse proxy, set `TRUST_PROXY_HOPS` to the exact trusted proxy count; it defaults to `0`. The web app uses `NEXT_PUBLIC_API_BASE_URL` (defaults to `http://localhost:3000/v1`) and runs at `http://localhost:3000`. The mobile app uses `EXPO_PUBLIC_API_URL` (defaults to `http://localhost:3000/v1`; set a reachable host for a physical device or Android emulator).

Registration, login, refresh, logout and current-user endpoints are documented in the generated [OpenAPI document](docs/openapi.json). Web refresh tokens are held in tab-scoped session storage; the mobile app stores them with Expo SecureStore. Registration's 18+ checkbox records a self-declaration and does not represent identity or age verification.

The local stack targets PostgreSQL 19.0 and Redis 8.12.2. PostgreSQL 19 uses a separate Compose volume (`postgres_data_v19`). Never mount a PostgreSQL 16 data directory to PostgreSQL 19; preserve it and use a verified logical dump/restore when carrying local data forward. See [the technology upgrade plan](docs/TECH_STACK_UPGRADE_PLAN.md).

The web workspace uses React 19.3.1. The mobile workspace uses React 19.3.0 and React Native 0.88.2 as required by Expo SDK 58's compatibility set.
