import { headers } from "next/headers";
import type { Metadata } from "next";
import { runtimePrisma } from '@/lib/db/clients';
import { withAuthorizedTenant } from '@/lib/tenant/rls-client';
import { requirePageTenantRole } from '@/lib/server-rbac';
import { tvTokenValid } from "@/lib/tv-token";
import { resolveTenantByHost } from "@/lib/tenant";
import TvMap from "@/components/TvMap";
import type { PelangganPeta } from "@/components/PetaMap";

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const rawHost = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  const tenantCtx = resolveTenantByHost(rawHost);
  const branding = tenantCtx.tenant.branding;

  return {
    title: `Peta TV | ${branding.namaMitra}`,
    description: `Peta operasional fullscreen untuk layar besar / TV ${branding.namaMitra} - ${branding.kota}`,
  };
}

export const dynamic = "force-dynamic";

/**
 * /peta/tv?t=TV_VIEW_TOKEN
 *
 * Mode layar besar (TV / wallboard). Tanpa sidebar admin, fullscreen, dan
 * read-only. Membership Admin Mitra tetap wajib; token layar bukan pengganti
 * autentikasi, tenant membership, atau akses dokumen pelanggan.
 */
export default async function PetaTvPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string }>;
}) {
  const { tenantCtx, tenantFilter } = await requirePageTenantRole('admin');

  const { t } = await searchParams;

  if (!tvTokenValid(t)) {
    return (
      <div className="w-screen h-[100dvh] flex items-center justify-center bg-slate-950">
        <div className="text-center px-8">
          <p className="font-extrabold uppercase tracking-widest text-white text-2xl">
            Akses Ditolak
          </p>
          <p className="font-mono text-sm text-white/50 mt-3 uppercase tracking-wider">
            Token layar TV tidak valid / tidak disertakan
          </p>
          <p className="font-mono text-xs text-white/40 mt-6">
            Gunakan: <span className="text-emerald-400">/peta/tv?t=TOKEN</span>
          </p>
        </div>
      </div>
    );
  }

  // Data statis (pelanggan berkoordinat) diambil server-side sekali terisolasi per-tenant; data
  // realtime (petugas/kendaraan/lapak/pengaduan) di-polling oleh TvMap.
  const pelanggan = await withAuthorizedTenant({ tenantId: tenantCtx.tenant.id }, (tx) => tx.pelanggan.findMany({
    where: {
      deletedAt: null,
      ...tenantFilter,
      latitude: { not: null },
      longitude: { not: null },
    },
    select: {
      id: true,
      nama: true,
      kodePelanggan: true,
      alamat: true,
      fotoRumah: true,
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
  }), runtimePrisma);

  const pelangganPeta: PelangganPeta[] = pelanggan.map((p) => ({
    ...p,
    fotoRumah: p.fotoRumah ? `/api/pelanggan/${p.id}/foto` : null,
    statusTagihan: null,
  }));

  return (
    <TvMap
      pelanggan={pelangganPeta}
      token={t!}
      tenant={{
        namaMitra: tenantCtx.tenant.namaMitra,
        kota: tenantCtx.tenant.branding.kota,
        isPilot: tenantCtx.isPilot,
      }}
    />
  );
}
