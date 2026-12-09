import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createPgPool } from "@/lib/pg-pool";

const pool = createPgPool(process.env.DATABASE_URL, 5);

const adapter = new PrismaPg(pool);

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ adapter });

// Selalu simpan di globalThis agar warm Lambda Vercel & dev HMR memakai pool yang sama
globalForPrisma.prisma = prisma;
