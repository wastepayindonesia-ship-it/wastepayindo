/**
 * Helper cluster PostgreSQL disposable untuk test integrasi.
 *
 * Cluster dibuat di dalam `.pgtest/` pada checkout lokal (di-gitignore).
 * Tidak pernah menyentuh Supabase/produksi: koneksi hanya lewat Unix socket
 * lokal pada port acak.
 */
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);

export interface TestCluster {
  dataDir: string;
  socketDir: string;
  port: number;
  stop: () => Promise<void>;
}

function pickPort(): number {
  // Port tinggi acak; hindari 5432 agar tidak menabrak Postgres lokal pengguna.
  return 55000 + Math.floor(Math.random() * 5000);
}

async function waitReady(socketDir: string, port: number, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await execFileAsync("pg_isready", ["-h", socketDir, "-p", String(port)]);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error("PostgreSQL test cluster tidak siap dalam batas waktu");
}

/**
 * Jalankan `initdb` + `pg_ctl start` pada direktori sementara.
 * Dipanggil dari `beforeAll` test integrasi.
 */
export async function startTestCluster(): Promise<TestCluster> {
  const base = mkdtempSync(path.join(tmpdir(), "wastepay-rls-"));
  const dataDir = path.join(base, "data");
  const socketDir = base;
  const port = pickPort();

  await execFileAsync("initdb", [
    "-D",
    dataDir,
    "-U",
    "postgres",
    "--auth=trust",
    "-E",
    "UTF8",
  ]);

  const start = spawn(
    "pg_ctl",
    ["-D", dataDir, "-l", path.join(base, "server.log"), "-o", `-p ${port} -k ${socketDir}`, "start"],
    { stdio: "ignore" }
  );
  await new Promise<void>((resolve, reject) => {
    start.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`pg_ctl exit ${code}`))));
    start.on("error", reject);
  });

  await waitReady(socketDir, port);

  return {
    dataDir,
    socketDir,
    port,
    stop: async () => {
      await execFileAsync("pg_ctl", ["-D", dataDir, "-m", "immediate", "stop"]).catch(() => {});
      rmSync(base, { recursive: true, force: true });
    },
  };
}
