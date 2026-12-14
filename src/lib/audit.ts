import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getSession } from "./auth";

type Aksi = "create" | "update" | "delete";

/**
 * Konteks opsional untuk audit.
 *
 * Setelah RLS fail-closed dipasang, `AuditLog` hanya dapat ditulis di dalam
 * transaksi yang memiliki `app.current_tenant_id` dan `tenantId` baris yang
 * cocok. Pemanggil dari route ter-scope WAJIB meneruskan `tx` + `tenantId`;
 * tanpa itu insert ditolak policy. Untuk transaksi ter-scope, kegagalan audit
 * diteruskan agar transaksi dapat rollback; pemanggil lama tetap best-effort.
 */
export interface AuditScope {
  tx?: Prisma.TransactionClient;
  tenantId?: string | null;
  actorId?: number;
}

/**
 * Catat aksi ke tabel AuditLog. Dipanggil setelah mutasi berhasil.
 * Data lama/baru disimpan sebagai JSON (dipotong untuk keamanan & ukuran).
 */
export async function logAudit(
  aksi: Aksi,
  entitas: string,
  entitasId: number | string,
  dataLama?: unknown,
  dataBaru?: unknown,
  scope?: AuditScope
): Promise<void> {
  try {
    const session = await getSession();
    const client = scope?.tx ?? prisma;

    await client.auditLog.create({
      data: {
        aksi,
        entitas,
        entitasId: Number(entitasId),
        dataLama: dataLama != null ? safeJson(dataLama) : null,
        dataBaru: dataBaru != null ? safeJson(dataBaru) : null,
        userId: scope?.actorId ?? session?.id ?? null,
        tenantId: scope?.tenantId ?? null,
      },
    });
  } catch (error) {
    if (scope?.tx) throw error;
    // Pemanggil legacy di luar transaksi masih best-effort.
  }
}

function safeJson(data: unknown): string {
  try {
    const json = JSON.stringify(data);
    return json && json.length > 4000 ? `${json.slice(0, 4000)}…` : json ?? "null";
  } catch {
    return String(data);
  }
}
