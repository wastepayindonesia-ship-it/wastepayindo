import { prisma } from "./prisma";
import { RT_RTRW_DEPOK } from "./zona-depok";

export const MIN_MITRA_PER_KECAMATAN = 1;
export const MAX_MITRA_PER_KECAMATAN = 5;

/** Status kuota slot kecamatan Depok */
export type KecamatanQuotaStatus = "BLANK_SPOT" | "TERBUKA" | "PENUH";

/** Daftar 11 kecamatan resmi Kota Depok beserta kelurahannya dari data geo Kemendagri (3276). */
export const DEPOK_KECAMATAN_LIST: string[] = Array.from(
  new Set(RT_RTRW_DEPOK.map((r) => r.kecamatan.trim()))
).sort((a, b) => a.localeCompare(b, "id"));

export function normalizeDepokKecamatan(input?: string | null): string | null {
  if (!input) return null;
  const cleaned = input.replace(/^kec\.?\s*/i, "").replace(/^kecamatan\s+/i, "").trim().toLowerCase();
  const matched = DEPOK_KECAMATAN_LIST.find((k) => k.toLowerCase() === cleaned);
  return matched || null;
}

export function getKelurahanByKecamatanDepok(kecamatan: string): string[] {
  const norm = normalizeDepokKecamatan(kecamatan) || kecamatan;
  return Array.from(
    new Set(
      RT_RTRW_DEPOK.filter((r) => r.kecamatan.toLowerCase() === norm.toLowerCase()).map((r) => r.kelurahan)
    )
  ).sort((a, b) => a.localeCompare(b, "id"));
}

export function computeQuotaStatus(activeCount: number, maxMitra = MAX_MITRA_PER_KECAMATAN): KecamatanQuotaStatus {
  if (activeCount <= 0) return "BLANK_SPOT";
  if (activeCount >= maxMitra) return "PENUH";
  return "TERBUKA";
}

export interface KecamatanSlotSummary {
  kecamatan: string;
  kota: string;
  minMitra: number;
  maxMitra: number;
  activeCount: number;
  reservedCount: number;
  occupiedSlots: number;
  remainingSlots: number;
  waitlistCount: number;
  status: KecamatanQuotaStatus;
  kelurahans: string[];
  mitras: Array<{
    id: string;
    slug: string;
    namaMitra: string;
    status: string;
    kelurahanFokus?: string | null;
  }>;
}

/**
 * Ambil rekap ketersediaan slot kemitraan (min 1, maks 5) untuk seluruh 11 kecamatan Kota Depok.
 * Memfallback secara aman bila tabel `KecamatanQuota` belum dimigrasi di DB lokal.
 */
export async function getDepokKecamatanSlotSummaries(): Promise<KecamatanSlotSummary[]> {
  const activeStatuses = new Set(["AKTIF", "RESERVED"]);
  const slotByKecamatan = new Map<
    string,
    {
      activeCount: number;
      reservedCount: number;
      waitlistCount: number;
      mitras: KecamatanSlotSummary["mitras"];
      minMitra: number;
      maxMitra: number;
    }
  >();

  for (const kec of DEPOK_KECAMATAN_LIST) {
    slotByKecamatan.set(kec, {
      activeCount: 0,
      reservedCount: 0,
      waitlistCount: 0,
      mitras: [],
      minMitra: MIN_MITRA_PER_KECAMATAN,
      maxMitra: MAX_MITRA_PER_KECAMATAN,
    });
  }

  try {
    const quotaRows = await prisma.kecamatanQuota.findMany({
      include: {
        allocations: {
          include: {
            tenant: {
              select: { id: true, slug: true, namaMitra: true, status: true },
            },
          },
        },
      },
    });

    for (const q of quotaRows) {
      const kecName = normalizeDepokKecamatan(q.kecamatan) || q.kecamatan;
      const bucket = slotByKecamatan.get(kecName) ?? {
        activeCount: 0,
        reservedCount: 0,
        waitlistCount: 0,
        mitras: [],
        minMitra: q.minMitra,
        maxMitra: q.maxMitra,
      };
      bucket.minMitra = q.minMitra;
      bucket.maxMitra = q.maxMitra;

      for (const alloc of q.allocations) {
        if (alloc.status === "AKTIF" && alloc.tenant.status === "aktif") {
          bucket.activeCount += 1;
          bucket.mitras.push({
            id: alloc.tenant.id,
            slug: alloc.tenant.slug,
            namaMitra: alloc.tenant.namaMitra,
            status: alloc.status,
            kelurahanFokus: alloc.kelurahanFokus,
          });
        } else if (alloc.status === "RESERVED") {
          bucket.reservedCount += 1;
          bucket.mitras.push({
            id: alloc.tenant.id,
            slug: alloc.tenant.slug,
            namaMitra: alloc.tenant.namaMitra,
            status: alloc.status,
            kelurahanFokus: alloc.kelurahanFokus,
          });
        } else if (alloc.status === "WAITLIST") {
          bucket.waitlistCount += 1;
        }
      }
      slotByKecamatan.set(kecName, bucket);
    }

    // Fallback: hitung juga tenant dengan `kecamatanUtama` yg belum punya row di TenantKecamatanAllocation
    const existingTenants = await prisma.tenant.findMany({
      where: {
        slug: { not: "o2w-core" },
        status: "aktif",
        kecamatanUtama: { not: null },
      },
      select: { id: true, slug: true, namaMitra: true, status: true, kecamatanUtama: true },
    });

    for (const t of existingTenants) {
      const kecName = normalizeDepokKecamatan(t.kecamatanUtama);
      if (!kecName) continue;
      const bucket = slotByKecamatan.get(kecName);
      if (!bucket) continue;
      if (!bucket.mitras.some((m) => m.id === t.id)) {
        bucket.activeCount += 1;
        bucket.mitras.push({
          id: t.id,
          slug: t.slug,
          namaMitra: t.namaMitra,
          status: "AKTIF",
        });
      }
    }

    // Tambahkan waitlist dari MitraRegistration yang berstatus waitlist / menunggu_review
    const waitingRegs = await prisma.mitraRegistration.findMany({
      where: {
        status: { in: ["waitlist", "menunggu_review"] },
        kecamatan: { not: null },
      },
      select: { kecamatan: true, status: true },
    });
    for (const reg of waitingRegs) {
      const kecName = normalizeDepokKecamatan(reg.kecamatan);
      if (!kecName) continue;
      const bucket = slotByKecamatan.get(kecName);
      if (bucket && reg.status === "waitlist") {
        bucket.waitlistCount += 1;
      }
    }
  } catch {
    // Jika DB belum dimigrasi atau offline (unit tests / cold build), fallback ke slot default
  }

  return Array.from(slotByKecamatan.entries()).map(([kecamatan, b]) => {
    const occupied = b.activeCount + b.reservedCount;
    const remainingSlots = Math.max(0, b.maxMitra - occupied);
    const status = occupied <= 0
      ? "BLANK_SPOT"
      : remainingSlots <= 0
      ? "PENUH"
      : "TERBUKA";

    return {
      kecamatan,
      kota: "Kota Depok",
      minMitra: b.minMitra,
      maxMitra: b.maxMitra,
      activeCount: b.activeCount,
      reservedCount: b.reservedCount,
      occupiedSlots: occupied,
      remainingSlots,
      waitlistCount: b.waitlistCount,
      status: activeStatuses.size ? status : "TERBUKA",
      kelurahans: getKelurahanByKecamatanDepok(kecamatan),
      mitras: b.mitras,
    };
  });
}

/**
 * Alokasi slot kecamatan secara atomik di dalam Prisma transaction.
 * Mengunci baris `KecamatanQuota` agar tidak pernah melebihi batas `maxMitra` (5).
 */
export async function allocateMitraSlotInTx(
  tx: any,
  opts: {
    tenantId: string;
    kecamatan: string;
    kelurahanFokus?: string | null;
  }
): Promise<{ status: "AKTIF" | "WAITLIST"; occupied: number; maxMitra: number }> {
  const canonicalKec = normalizeDepokKecamatan(opts.kecamatan) || opts.kecamatan.trim();

  const quota = await tx.kecamatanQuota.upsert({
    where: { kecamatan: canonicalKec },
    create: {
      kota: "Kota Depok",
      kecamatan: canonicalKec,
      minMitra: MIN_MITRA_PER_KECAMATAN,
      maxMitra: MAX_MITRA_PER_KECAMATAN,
      aktif: true,
    },
    update: {},
  });

  // Kunci baris kuota kecamatan untuk mencegah race condition overbooking 6/5
  await tx.$executeRaw`SELECT id FROM "KecamatanQuota" WHERE id = ${quota.id} FOR UPDATE`;

  const occupied = await tx.tenantKecamatanAllocation.count({
    where: {
      kecamatanQuotaId: quota.id,
      status: { in: ["AKTIF", "RESERVED"] },
      tenantId: { not: opts.tenantId },
    },
  });

  const maxMitra = quota.maxMitra || MAX_MITRA_PER_KECAMATAN;
  const allocStatus: "AKTIF" | "WAITLIST" = occupied < maxMitra ? "AKTIF" : "WAITLIST";

  await tx.tenantKecamatanAllocation.upsert({
    where: {
      tenantId_kecamatanQuotaId: {
        tenantId: opts.tenantId,
        kecamatanQuotaId: quota.id,
      },
    },
    create: {
      tenantId: opts.tenantId,
      kecamatanQuotaId: quota.id,
      status: allocStatus,
      kelurahanFokus: opts.kelurahanFokus || null,
      prioritasUrut: occupied + 1,
      activatedAt: allocStatus === "AKTIF" ? new Date() : null,
    },
    update: {
      status: allocStatus,
      kelurahanFokus: opts.kelurahanFokus || undefined,
      activatedAt: allocStatus === "AKTIF" ? new Date() : undefined,
    },
  });

  return {
    status: allocStatus,
    occupied: allocStatus === "AKTIF" ? occupied + 1 : occupied,
    maxMitra,
  };
}

/**
 * Tentukan mitra aktif terbaik di suatu kecamatan untuk pelanggan yang mendaftar dari portal utama WastePay (komisi 10%).
 * Memilih berdasarkan fokus kelurahan -> pemerataan beban pelanggan aktif.
 */
export async function pickBestMitraForDepokKecamatan(opts: {
  kecamatan: string;
  kelurahan?: string | null;
}): Promise<{ tenantId: string; namaMitra: string } | null> {
  const canonical = normalizeDepokKecamatan(opts.kecamatan) || opts.kecamatan.trim();
  const kelLower = opts.kelurahan?.trim().toLowerCase() || "";

  try {
    const allocs = await prisma.tenantKecamatanAllocation.findMany({
      where: {
        status: "AKTIF",
        kecamatanQuota: { kecamatan: { equals: canonical, mode: "insensitive" } },
        tenant: { status: "aktif" },
      },
      include: {
        tenant: {
          select: {
            id: true,
            namaMitra: true,
            _count: { select: { pelanggan: true } },
          },
        },
      },
      orderBy: [{ prioritasUrut: "asc" }, { id: "asc" }],
    });

    if (allocs.length > 0) {
      // Prioritaskan mitra dengan kelurahanFokus cocok, lalu beban pelanggan paling seimbang
      const scored = allocs.map((a) => {
        const fokus = (a.kelurahanFokus || "").toLowerCase();
        const matchKel = Boolean(kelLower && fokus.includes(kelLower));
        return {
          tenantId: a.tenant.id,
          namaMitra: a.tenant.namaMitra,
          score: (matchKel ? 1_000_000 : 0) - a.tenant._count.pelanggan,
        };
      });
      scored.sort((a, b) => b.score - a.score);
      return { tenantId: scored[0].tenantId, namaMitra: scored[0].namaMitra };
    }

    // Fallback ke Tenant.kecamatanUtama
    const fallbackTenants = await prisma.tenant.findMany({
      where: {
        status: "aktif",
        slug: { not: "o2w-core" },
        kecamatanUtama: { equals: canonical, mode: "insensitive" },
      },
      select: { id: true, namaMitra: true, _count: { select: { pelanggan: true } } },
      orderBy: { createdAt: "asc" },
    });

    if (fallbackTenants.length > 0) {
      fallbackTenants.sort((a, b) => a._count.pelanggan - b._count.pelanggan);
      return { tenantId: fallbackTenants[0].id, namaMitra: fallbackTenants[0].namaMitra };
    }
  } catch {
    // Fallback
  }

  return null;
}
