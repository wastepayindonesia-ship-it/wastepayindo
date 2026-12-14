import { prisma } from "@/lib/prisma";
import { withTenantWhere, type TenantScope } from "@/lib/tenant/isolation";
import { DAFTAR_HARI, NamaHari } from "@/lib/penugasan-jadwal";

export type SyncRuteResult = {
  success: boolean;
  ruteId: number;
  ruteNama: string;
  pelangganCount: number;
  jadwalCreated: number;
  hari: string[];
  message?: string;
};

/**
 * Sinkronisasi pelanggan ↔ rute ↔ jadwal.
 *
 * ## Scope tenant (SEC-19)
 *
 * Seluruh fungsi di modul ini WAJIB menerima `TenantScope` eksplisit. Sebelumnya
 * fungsi dipanggil tanpa scope sama sekali, sehingga:
 *  - `sinkronkanPelangganRute(ruteId)` membaca rute tenant mana pun dan menulis
 *    `jadwal` **tanpa `tenantId`** (baris join menjadi milik tenant mana pun),
 *  - `sinkronkanSemuaRute()` memproses rute **seluruh tenant** dalam satu request
 *    milik satu tenant,
 *  - `getPelangganRuteDetail()` mengembalikan daftar pelanggan lintas tenant
 *    beserta jadwalnya,
 *  - `aturSettingHariPelanggan()` menulis `jadwal` untuk pasangan
 *    pelanggan/rute yang tidak diverifikasi kepemilikannya.
 *
 * `scope` tidak memiliki nilai default: pemanggil yang lupa memberikannya gagal
 * pada type-check, bukan diam-diam mengakses seluruh database.
 */
export async function sinkronkanPelangganRute(
  ruteId: number,
  scope: TenantScope
): Promise<SyncRuteResult> {
  const rute = await prisma.rute.findFirst({
    where: withTenantWhere({ id: ruteId }, scope),
    select: {
      id: true,
      nama: true,
      hari: true,
      jam: true,
      aktif: true,
      zonaId: true,
      kelurahanId: true,
      kelurahans: { select: { id: true, nama: true } },
      zonas: { select: { id: true, nama: true, kelurahanId: true } },
      kelurahan: { select: { id: true, nama: true } },
      zona: { select: { id: true, nama: true, kelurahanId: true } },
    },
  });

  if (!rute) {
    throw new Error(`Rute #${ruteId} tidak ditemukan`);
  }

  // Parse hari layanan aktif (misal "Senin,Rabu,Jumat")
  const hariList = (rute.hari || "")
    .split(",")
    .map((s) => s.trim())
    .filter((h): h is string => DAFTAR_HARI.includes(h as NamaHari));

  if (hariList.length === 0) {
    return {
      success: true,
      ruteId: rute.id,
      ruteNama: rute.nama,
      pelangganCount: 0,
      jadwalCreated: 0,
      hari: [],
      message: "Rute tidak memiliki hari layanan aktif",
    };
  }

  // Kumpulkan Zona IDs yang dicakup rute
  const zonaIds = new Set<number>();
  if (rute.zonaId) zonaIds.add(rute.zonaId);
  if (rute.zonas && Array.isArray(rute.zonas)) {
    rute.zonas.forEach((z) => zonaIds.add(z.id));
  }

  // Kumpulkan Kelurahan IDs yang dicakup rute
  const kelurahanIds = new Set<number>();
  if (rute.kelurahanId) kelurahanIds.add(rute.kelurahanId);
  if (rute.kelurahans && Array.isArray(rute.kelurahans)) {
    rute.kelurahans.forEach((k) => kelurahanIds.add(k.id));
  }

  const zonaIdArr = Array.from(zonaIds);
  const kelIdArr = Array.from(kelurahanIds);

  if (zonaIdArr.length === 0 && kelIdArr.length === 0) {
    return {
      success: true,
      ruteId: rute.id,
      ruteNama: rute.nama,
      pelangganCount: 0,
      jadwalCreated: 0,
      hari: hariList,
      message: "Rute belum memiliki cakupan zona atau kelurahan",
    };
  }

  // Buat query untuk mencocokkan pelanggan: prioritaskan spesifikasi zona/blok jika dipilih
  const orConditions: any[] = [];
  if (zonaIdArr.length > 0) {
    orConditions.push({
      wilayah: { zonaId: { in: zonaIdArr } },
    });
  } else if (kelIdArr.length > 0) {
    orConditions.push({
      kelurahanId: { in: kelIdArr },
    });
  }

  const pelangganList = await prisma.pelanggan.findMany({
    where: withTenantWhere(
      {
        deletedAt: null,
        status: "aktif",
        OR: orConditions,
      },
      scope
    ),
    select: {
      id: true,
      nama: true,
      alamat: true,
      kelurahanId: true,
      wilayahId: true,
      wilayah: { select: { zonaId: true } },
    },
  });

  const finalJam = rute.jam && rute.jam.trim() ? rute.jam.trim() : "08:00";
  const pelangganIds = pelangganList.map((p) => p.id);

  if (pelangganIds.length > 0) {
    // 1. Siapkan seluruh jadwal penjemputan untuk pelanggan dan hari aktif
    const jadwalRecords: Array<{
      pelangganId: number;
      ruteId: number;
      hari: string;
      jam: string;
      aktif: boolean;
      tenantId: string;
    }> = [];

    for (const p of pelangganList) {
      for (const h of hariList) {
        jadwalRecords.push({
          pelangganId: p.id,
          ruteId: rute.id,
          hari: h,
          jam: finalJam,
          aktif: true,
          tenantId: scope.tenantId,
        });
      }
    }

    // 2. Batch insert dengan skipDuplicates (1 query super cepat)
    if (jadwalRecords.length > 0) {
      await prisma.jadwal.createMany({
        data: jadwalRecords,
        skipDuplicates: true,
      });

      // 3. Pastikan record yang sudah ada diaktifkan kembali
      await prisma.jadwal.updateMany({
        where: withTenantWhere(
          {
            ruteId: rute.id,
            pelangganId: { in: pelangganIds },
            hari: { in: hariList },
          },
          scope
        ),
        data: {
          aktif: true,
          jam: finalJam,
        },
      });
    }

    // 4. Nonaktifkan hari yang tidak lagi masuk dalam layanan rute ini
    await prisma.jadwal.updateMany({
      where: withTenantWhere(
        {
          ruteId: rute.id,
          pelangganId: { in: pelangganIds },
          hari: { notIn: hariList },
        },
        scope
      ),
      data: { aktif: false },
    });

    // 5. Nonaktifkan pelanggan yang tidak lagi berada di cakupan rute ini
    await prisma.jadwal.updateMany({
      where: withTenantWhere(
        {
          ruteId: rute.id,
          pelangganId: { notIn: pelangganIds },
        },
        scope
      ),
      data: { aktif: false },
    });
  } else {
    // Jika tidak ada pelanggan di cakupan rute ini, nonaktifkan seluruh jadwal rute
    await prisma.jadwal.updateMany({
      where: withTenantWhere({ ruteId: rute.id }, scope),
      data: { aktif: false },
    });
  }

  return {
    success: true,
    ruteId: rute.id,
    ruteNama: rute.nama,
    pelangganCount: pelangganList.length,
    jadwalCreated: pelangganList.length * hariList.length,
    hari: hariList,
  };
}

/**
 * Sinkronkan seluruh rute aktif dengan pelanggan di cakupan masing-masing.
 */
export async function sinkronkanSemuaRute(scope: TenantScope) {
  const activeRoutes = await prisma.rute.findMany({
    where: withTenantWhere({ aktif: true }, scope),
    select: { id: true, nama: true },
  });

  let totalPelangganLinked = 0;
  let totalJadwalCreated = 0;
  const details: SyncRuteResult[] = [];

  for (const r of activeRoutes) {
    try {
      const res = await sinkronkanPelangganRute(r.id, scope);
      totalPelangganLinked += res.pelangganCount;
      totalJadwalCreated += res.jadwalCreated;
      details.push(res);
    } catch (err) {
      console.warn(`[sinkronkanSemuaRute] Error syncing rute #${r.id}:`, err);
    }
  }

  return {
    success: true,
    rutesProcessed: activeRoutes.length,
    totalPelangganLinked,
    totalJadwalCreated,
    details,
  };
}

/**
 * Ambil daftar pelanggan yang berada di cakupan rute ini beserta jadwal aktifnya.
 */
export async function getPelangganRuteDetail(ruteId: number, scope: TenantScope) {
  let rute: any;
  try {
    rute = await prisma.rute.findFirst({
      where: withTenantWhere({ id: ruteId }, scope),
      select: {
        id: true,
        nama: true,
        hari: true,
        jam: true,
        aktif: true,
        zonaId: true,
        kelurahanId: true,
        kelurahans: { select: { id: true, nama: true } },
        zonas: { select: { id: true, nama: true, kelurahanId: true } },
        kelurahan: { select: { id: true, nama: true } },
        zona: { select: { id: true, nama: true, kelurahanId: true } },
        petugas: { select: { id: true, nama: true } },
        kendaraan: { select: { id: true, nama: true, platNomor: true, jenis: true } },
      },
    });
  } catch {
    rute = await prisma.rute.findFirst({
      where: withTenantWhere({ id: ruteId }, scope),
      select: {
        id: true,
        nama: true,
        hari: true,
        jam: true,
        aktif: true,
        zonaId: true,
        kelurahanId: true,
        kelurahans: { select: { id: true, nama: true } },
        zonas: { select: { id: true, nama: true, kelurahanId: true } },
        kelurahan: { select: { id: true, nama: true } },
        zona: { select: { id: true, nama: true, kelurahanId: true } },
        petugas: { select: { id: true, nama: true } },
      },
    });
  }

  if (!rute) {
    throw new Error(`Rute #${ruteId} tidak ditemukan`);
  }

  const zonaIds = new Set<number>();
  if (rute.zonaId) zonaIds.add(rute.zonaId);
  if (rute.zonas && Array.isArray(rute.zonas)) {
    rute.zonas.forEach((z) => zonaIds.add(z.id));
  }

  const kelurahanIds = new Set<number>();
  if (rute.kelurahanId) kelurahanIds.add(rute.kelurahanId);
  if (rute.kelurahans && Array.isArray(rute.kelurahans)) {
    rute.kelurahans.forEach((k) => kelurahanIds.add(k.id));
  }

  const zonaIdArr = Array.from(zonaIds);
  const kelIdArr = Array.from(kelurahanIds);

  const orConditions: any[] = [];
  if (zonaIdArr.length > 0) {
    orConditions.push({ wilayah: { zonaId: { in: zonaIdArr } } });
  } else if (kelIdArr.length > 0) {
    orConditions.push({ kelurahanId: { in: kelIdArr } });
  }

  const pelanggan = orConditions.length > 0
    ? await prisma.pelanggan.findMany({
        where: withTenantWhere(
          {
            deletedAt: null,
            status: "aktif",
            OR: orConditions,
          },
          scope
        ),
        include: {
          kelurahan: { select: { id: true, nama: true } },
          wilayah: {
            select: {
              id: true,
              nama: true,
              zonaId: true,
              zona: { select: { id: true, nama: true } },
            },
          },
          jadwal: {
            where: { ruteId: rute.id, aktif: true },
            select: { id: true, hari: true, jam: true, aktif: true },
          },
        },
        orderBy: [{ nama: "asc" }],
      })
    : [];

  return {
    rute,
    pelanggan,
  };
}

/**
 * Atur setting hari penjemputan khusus untuk satu pelanggan di rute ini.
 */
export async function aturSettingHariPelanggan(opts: {
  ruteId: number;
  pelangganId: number;
  hariList: string[];
  jam?: string | null;
  scope: TenantScope;
}) {
  const { ruteId, pelangganId, hariList, jam, scope } = opts;
  const finalJam = jam && jam.trim() ? jam.trim() : "08:00";

  const validHari = hariList.filter((h): h is string => DAFTAR_HARI.includes(h as NamaHari));

  // Rute dan pelanggan wajib milik tenant yang sama sebelum jadwal disentuh.
  const [rute, pelanggan] = await Promise.all([
    prisma.rute.findFirst({
      where: withTenantWhere({ id: ruteId }, scope),
      select: { id: true },
    }),
    prisma.pelanggan.findFirst({
      where: withTenantWhere({ id: pelangganId }, scope),
      select: { id: true },
    }),
  ]);
  if (!rute) throw new Error(`Rute #${ruteId} tidak ditemukan pada tenant ini`);
  if (!pelanggan) throw new Error(`Pelanggan #${pelangganId} tidak ditemukan pada tenant ini`);

  // Nonaktifkan hari yang tidak lagi dipilih
  await prisma.jadwal.updateMany({
    where: withTenantWhere(
      {
        pelangganId,
        ruteId,
        hari: { notIn: validHari },
      },
      scope
    ),
    data: { aktif: false },
  });

  // Upsert hari yang dipilih
  for (const h of validHari) {
    await prisma.jadwal.upsert({
      where: {
        pelangganId_ruteId_hari: {
          pelangganId,
          ruteId,
          hari: h,
        },
      },
      create: {
        pelangganId,
        ruteId,
        hari: h,
        jam: finalJam,
        aktif: true,
        tenantId: scope.tenantId,
      },
      update: {
        aktif: true,
        jam: finalJam,
      },
    });
  }

  return { success: true, pelangganId, ruteId, hari: validHari };
}
