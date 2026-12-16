import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/**
 * Retries a read/lookup operation once on transient pooler/connection drops
 * (e.g. Prisma P1001/P1017 on idle serverless PostgreSQL sockets) while still
 * failing closed if the database remains unreachable.
 */
export async function withDbRetry<T>(operation: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await operation();
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code;
    const message = error instanceof Error ? error.message : String(error);
    const isTransient =
      code === 'P1001' ||
      code === 'P1017' ||
      /connection|closed|timeout|reset|socket|ECONNRESET|ETIMEDOUT/i.test(message);

    if (retries > 0 && isTransient) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return withDbRetry(operation, retries - 1);
    }
    throw error;
  }
}

export default prisma;
