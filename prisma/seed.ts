import { PrismaClient } from '@prisma/client';
import { seedDatabase } from '../src/database/seed';

async function main() {
  const prisma = new PrismaClient();
  try {
    const seeded = await seedDatabase(prisma);
    console.log(seeded ? 'Demo data loaded.' : 'Database already contains data, nothing to do.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
