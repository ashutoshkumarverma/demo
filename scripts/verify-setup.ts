import { ensureForeignKeys, getPrismaClient } from '../apps/api/src/prisma/prisma.service.ts';

async function verify() {
  const prisma = getPrismaClient();
  await ensureForeignKeys(prisma);

  const [roles, permissions, brands, models, settings, templates, terms] = await Promise.all([
    prisma.role.count(),
    prisma.permission.count(),
    prisma.brand.count(),
    prisma.deviceModel.count(),
    prisma.companySetting.count(),
    prisma.documentTemplate.count(),
    prisma.termsVersion.count(),
  ]);

  console.log(
    JSON.stringify(
      {
        status: 'VERIFIED',
        counts: { roles, permissions, brands, models, settings, templates, terms },
      },
      null,
      2,
    ),
  );

  if (roles < 5 || permissions < 20 || brands < 3 || models < 5 || terms < 1) {
    throw new Error('Seed verification failed: expected baseline records were not found.');
  }

  await prisma.$disconnect();
}

verify().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
