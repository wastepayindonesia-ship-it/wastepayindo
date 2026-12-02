import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const rawConnectionString = process.env.DATABASE_URL?.trim();

// Bersihkan parameter sslmode dari connectionString agar tidak menimpa konfigurasi SSL Pool
const connectionString = rawConnectionString?.replace(/[?&]sslmode=[^&]+/g, "").replace(/\?$/, "");

const isProd = process.env.NODE_ENV === "production";

// Konfigurasi pool pg untuk Serverless (Vercel):
// max: 1 per Lambda instance untuk mencegah terlampauinya limit koneksi Supabase saat burst traffic
// idleTimeoutMillis: 1000 agar koneksi segera dibebaskan kembali ke pooler.
const pool = new Pool({
  connectionString,
  // max: dihapus agar request paralel dalam satu eksekusi lambda tidak saling menunggu. 
  // (Supavisor di port 6543 yang akan menangani pembatasan koneksi server).
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  ssl: isProd || process.env.DATABASE_SSL === "true" || rawConnectionString?.includes("supabase.com") || rawConnectionString?.includes("sumobase.my.id")
    ? { rejectUnauthorized: false }
    : undefined,
});

// Prevent unhandled idle client errors from crashing the Node.js process when a pooler drops a connection.
pool.on("error", (err) => {
  console.error("[pg.Pool] Idle client error:", err.message);
});

const adapter = new PrismaPg(pool);

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
