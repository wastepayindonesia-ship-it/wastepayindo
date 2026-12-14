import { headers } from "next/headers";
import type { Metadata } from "next";
import { runtimePrisma } from '@/lib/db/clients';
import { withAuthorizedTenant } from '@/lib/tenant/rls-client';
import { requirePageTenantRole } from '@/lib/server-rbac';
import PetaMap from "@/components/PetaMap";
import type { PelangganPeta, RutePeta } from "@/components/PetaMap";
import type { KendaraanPeta, PetugasPeta, TransitPeta } from "@/components/MapView";
import { getPetugasKelurahan } from "@/lib/scope";
import { resolveTenantWithDbFallback } from "@/lib/tenant";
import "./peta.css";

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const rawHost = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const tenantCtx = await resolveTenantWithDbFallback(rawHost);
  const branding = tenantCtx.tenant.branding;

  return {
    title: `Peta Wilayah & Navigasi Lapangan | ${branding.namaMitra}`,
    description: `Peta interaktif seluruh pelanggan dan rute armada kebersihan ${branding.namaMitra} - ${branding.kota}`,
  };
}

export const dynamic = "force-dynamic";

/**
 * Peta administratif tenant: membership Admin Mitra wajib dan seluruh query
 * memakai restricted tenant transaction. Driver menggunakan workspace assignment;
 * token bersama tidak memberikan akses ke roster atau data finansial pelanggan.
 * - Fullscreen, responsif mobile & desktop, tanpa gangguan sidebar/navbar admin.
 */
export default async function PetaPage() {
  const { session, tenantCtx, tenantFilter } = await requirePageTenantRole('admin');

  // ── Scope kelurahan jika petugas login dengan profil khusus ──
  // Token peta tidak boleh memperluas hak akun petugas yang sedang login.
  let scopeKelurahanId: number | null = null;
  let petugasTanpaProfil = false;
  if (session && session.role === "petugas") {
    scopeKelurahanId = await getPetugasKelurahan(session.id);
    if (!scopeKelurahanId) petugasTanpaProfil = true;
  }
  // Pengunjung ber-token / non-scoped / admin → lihat semua titik dalam tenant;
  // Petugas berprofil spesifik (tanpa token) → hanya kelurahannya;
  // Petugas tanpa profil → tidak dapat data
  const scope = scopeKelurahanId
    ? { kelurahanId: scopeKelurahanId }
    : petugasTanpaProfil
      ? { id: -1 }
      : {};

  let data: PelangganPeta[] = [];
  let rutePeta: RutePeta[] = [];
  let petugasPeta: PetugasPeta[] = [];
  let kendaraanPeta: KendaraanPeta[] = [];
  let transitPeta: TransitPeta[] = [];
  let wilayahList: { id: number; nama: string; kelurahanRef?: { nama: string } | null }[] = [];

  try {
    const snapshot = await withAuthorizedTenant({ tenantId: tenantCtx.tenant.id }, async (prisma) => {
    let data: PelangganPeta[] = [];
    let rutePeta: RutePeta[] = [];
    let petugasPeta: PetugasPeta[] = [];
    let kendaraanPeta: KendaraanPeta[] = [];
    let transitPeta: TransitPeta[] = [];
    let wilayahList: { id: number; nama: string; kelurahanRef?: { nama: string } | null }[] = [];
    const [pList, wList, tagihanList, rList] = await Promise.all([
      prisma.pelanggan.findMany({
        where: {
          deletedAt: null,
          ...tenantFilter,
          ...scope,
        },
        select: {
          id: true,
          nama: true,
          kodePelanggan: true,
          alamat: true,
          rtRw: true,
          noTelepon: true,
          status: true,
          kategori: true,
          latitude: true,
          longitude: true,
          patokanLokasi: true,
          wilayah: { select: { id: true, nama: true } },
        },
        orderBy: { kodePelanggan: "asc" },
      }),
      prisma.wilayah.findMany({
        where: tenantFilter,
        select: { id: true, nama: true, kelurahanRef: { select: { nama: true } } },
        orderBy: { nama: "asc" },
      }),
      prisma.tagihan.findMany({
        where: {
          ...tenantFilter,
          tahun: { gte: new Date().getFullYear() - 1 },
          ...(scopeKelurahanId
            ? { pelanggan: { kelurahanId: scopeKelurahanId } }
            : petugasTanpaProfil
              ? { id: -1 }
              : {}),
        },
        select: { pelangganId: true, status: true, bulan: true, tahun: true, jatuhTempo: true, jumlah: true },
        orderBy: [{ tahun: "desc" }, { bulan: "desc" }],
      }),
      prisma.rute.findMany({
        where: {
          ...tenantFilter,
          ...(scopeKelurahanId
            ? { aktif: true, kelurahanId: scopeKelurahanId }
            : petugasTanpaProfil
              ? { id: -1 }
              : { aktif: true }),
        },
        select: {
          id: true,
          nama: true,
          hari: true,
          jam: true,
          petugas: { select: { nama: true } },
          kelurahan: { select: { nama: true } },
          jadwal: {
            select: {
              pelanggan: {
                select: { id: true, nama: true, latitude: true, longitude: true },
              },
            },
          },
        },
      }),
    ]);

    wilayahList = wList;

    // Riwayat Tagihan per pelanggan (Maks 6 bulan terakhir)
    const riwayatMap = new Map<number, { bulan: number; tahun: number; status: string; jatuhTempo: string | null; jumlah: number }[]>();
    for (const t of tagihanList) {
      if (!riwayatMap.has(t.pelangganId)) riwayatMap.set(t.pelangganId, []);
      const riwayat = riwayatMap.get(t.pelangganId)!;
      if (riwayat.length < 6) {
        riwayat.push({ bulan: t.bulan, tahun: t.tahun, status: t.status, jatuhTempo: t.jatuhTempo ? t.jatuhTempo.toISOString() : null, jumlah: t.jumlah });
      }
    }

    data = pList.map((p) => {
      const riwayat = riwayatMap.get(p.id) || [];
      return {
        ...p,
        alamat: p.alamat || "",
        statusTagihan: riwayat.length > 0 ? riwayat[0].status : null,
        riwayatTagihan: riwayat,
      };
    });

    rutePeta = rList.map((r) => ({
      id: r.id,
      nama: r.nama,
      hari: r.hari,
      jam: r.jam,
      petugas: r.petugas?.nama ?? null,
      wilayahNama: r.kelurahan?.nama ?? null,
      anggota: r.jadwal
        .map((j) => j.pelanggan)
        .filter((pl) => pl.latitude != null && pl.longitude != null)
        .map((pl) => ({
          id: pl.id,
          nama: pl.nama,
          latitude: pl.latitude!,
          longitude: pl.longitude!,
        })),
    }));

    // ── Lokasi terakhir petugas aktif (data awal peta realtime) ──
    const lokasiRaw = await prisma.lokasiPetugas.findMany({
      where: {
        ...tenantFilter,
        petugas: {
          ...tenantFilter,
          ...(scopeKelurahanId
            ? { kelurahanId: scopeKelurahanId, aktif: true }
            : petugasTanpaProfil
              ? { id: -1 }
              : { aktif: true }),
        },
      },
      distinct: ["petugasId"],
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        latitude: true,
        longitude: true,
        akurasi: true,
        sumber: true,
        createdAt: true,
        petugas: { select: { id: true, nama: true, jabatan: true, aktif: true } },
      },
    });

    petugasPeta = lokasiRaw.map((t) => ({
      petugasId: t.petugas.id,
      nama: t.petugas.nama,
      jabatan: t.petugas.jabatan,
      latitude: t.latitude,
      longitude: t.longitude,
      akurasi: t.akurasi,
      sumber: t.sumber,
      updatedAt: t.createdAt.toISOString(),
    }));

    // ── Kendaraan: lokasi terakhir + titik transit (data awal peta) ──
    const [kendaraanRaw, transitList] = await Promise.all([
      prisma.lokasiKendaraan.findMany({
        where: {
          ...tenantFilter,
          kendaraan: {
            ...tenantFilter,
            ...(scopeKelurahanId
              ? { aktif: true, petugas: { kelurahanId: scopeKelurahanId } }
              : petugasTanpaProfil
                ? { id: -1 }
                : { aktif: true }),
          },
        },
        distinct: ["kendaraanId"],
        orderBy: { createdAt: "desc" },
        select: {
          latitude: true,
          longitude: true,
          akurasi: true,
          createdAt: true,
          kendaraan: {
            select: { id: true, nama: true, platNomor: true, jenis: true, aktif: true, petugas: { select: { nama: true } } },
          },
        },
      }),
      prisma.titikTransit.findMany({
        where: tenantFilter,
        select: { id: true, nama: true, alamat: true, latitude: true, longitude: true, aktif: true, catatan: true },
        orderBy: { nama: "asc" },
      }),
    ]);

    kendaraanPeta = kendaraanRaw.map((t) => ({
      kendaraanId: t.kendaraan.id,
      nama: t.kendaraan.nama,
      platNomor: t.kendaraan.platNomor,
      jenis: t.kendaraan.jenis,
      pengemudi: t.kendaraan.petugas?.nama ?? null,
      latitude: t.latitude,
      longitude: t.longitude,
      akurasi: t.akurasi,
      updatedAt: t.createdAt.toISOString(),
    }));

    transitPeta = transitList.map((t) => ({
      id: t.id,
      nama: t.nama,
      alamat: t.alamat,
      latitude: t.latitude,
      longitude: t.longitude,
      aktif: t.aktif,
      catatan: t.catatan,
    }));
    return { data, rutePeta, petugasPeta, kendaraanPeta, transitPeta, wilayahList };
    }, runtimePrisma);
    ({ data, rutePeta, petugasPeta, kendaraanPeta, transitPeta, wilayahList } = snapshot);
  } catch (err) {
    console.error("PetaPage data fetch error:", err);
  }

  // ── Profil petugas yang sedang login (untuk tombol Mulai Lacak GPS) ──
  const profilSaya = null;
  const kendaraanSaya: { id: number; nama: string; platNomor: string | null; jenis: string }[] = [];

  const activeToken = null;

  return (
    <div className="w-screen h-[100dvh] overflow-hidden relative bg-slate-900">
      <PetaMap
        pelanggan={data}
        wilayah={wilayahList}
        rute={rutePeta}
        petugasAwal={petugasPeta}
        kendaraanAwal={kendaraanPeta}
        transitAwal={transitPeta}
        profilSaya={profilSaya}
        kendaraanSaya={kendaraanSaya}
        token={activeToken}
        tenant={{
          id: tenantCtx.tenant.id,
          slug: tenantCtx.tenant.slug,
          namaMitra: tenantCtx.tenant.namaMitra,
          kota: tenantCtx.tenant.branding.kota || "Indonesia",
          isPilot: tenantCtx.isPilot,
        }}
      />
    </div>
  );
}
