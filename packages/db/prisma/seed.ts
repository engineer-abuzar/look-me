import { createPrismaClient } from '../src/client.js';

const prisma = createPrismaClient();

async function main(): Promise<void> {
  await prisma.featureFlag.upsert({
    where: { key: 'offline_meetings' },
    update: { enabled: false, regions: [], rolloutPercent: 0 },
    create: { key: 'offline_meetings', enabled: false, regions: [], rolloutPercent: 0 },
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
