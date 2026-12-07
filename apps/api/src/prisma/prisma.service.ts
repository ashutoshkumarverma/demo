import { PrismaClient } from '@prisma/client';

declare global {
  var __masqPrisma: PrismaClient | undefined;
}

export function getPrismaClient(): PrismaClient {
  if (!globalThis.__masqPrisma) {
    const databaseUrl = process.env.DATABASE_URL || 'file:./dev.db';
    const client = new PrismaClient({
      datasources: {
        db: { url: databaseUrl },
      },
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
    globalThis.__masqPrisma = client;
  }
  return globalThis.__masqPrisma;
}

let foreignKeysEnabled = false;

export async function ensureForeignKeys(client: PrismaClient = getPrismaClient()): Promise<void> {
  if (foreignKeysEnabled) return;
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (dbUrl.startsWith('file:')) {
    await client.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
  }
  foreignKeysEnabled = true;
}

export async function disconnectPrisma(): Promise<void> {
  if (globalThis.__masqPrisma) {
    await globalThis.__masqPrisma.$disconnect();
    globalThis.__masqPrisma = undefined;
    foreignKeysEnabled = false;
  }
}
