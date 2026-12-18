
Creator Membership Platform

## Local M0 setup

Prerequisites: Node.js 22, pnpm 10.18.3, Docker with Compose.

```sh
corepack enable
corepack prepare pnpm@10.18.3 --activate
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
