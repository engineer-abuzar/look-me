
Creator Membership Platform

## Local M0 setup

Prerequisites: Node.js 26.13.0 LTS, pnpm 12.30.1, and Docker with Compose.

```sh
corepack enable
corepack prepare pnpm@12.30.1 --activate
cp .env.example .env
pnpm install
docker compose up -d postgres redis minio
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

PostgreSQL: `localhost:5432`  
Redis: `localhost:6379`  
MinIO API: `localhost:9000`  
MinIO console: `localhost:9001`

The local stack targets PostgreSQL 19.0 and Redis 8.12.2. PostgreSQL 19 uses a separate Compose volume (`postgres_data_v19`). Never mount a PostgreSQL 16 data directory to PostgreSQL 19; preserve it and use a verified logical dump/restore when carrying local data forward. See [the technology upgrade plan](docs/TECH_STACK_UPGRADE_PLAN.md).

The web workspace uses React 19.3.1. The mobile workspace uses React 19.3.0 and React Native 0.88.2 as required by Expo SDK 58's compatibility set.
