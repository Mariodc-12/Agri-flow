// packages/database/index.ts
import { PrismaClient } from '@prisma/client';

export * from '@prisma/client';

// This ensures we don't open too many connections to the database
const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma = globalForPrisma.prisma || new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;