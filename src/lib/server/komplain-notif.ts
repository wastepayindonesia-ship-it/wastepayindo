import { prisma } from "@/lib/prisma";
import {
  isWaEnabled,
  kirimWhatsApp,
  resolveTenantWaDispatch,
  templateUpdateKomplainPelanggan,
} from "@/lib/wa";
import { KNOWN_TENANTS, getAllCachedTenants } from "@/lib/tenant";

const KOMPLAIN_SELESAI_DEDUP_MS = 24 * 60 * 60 * 1000;

export function buildKomplainSelesaiNotifJudul(tiketId: number): string {
  return `Konfirmasi Penjemputan Sampah #KMP-${tiketId}`;
}

/**
 * Mengirim notifikasi WA pembaruan status pengaduan ke pelanggan secara idempoten.
 * Untuk status "selesai", mencegah pengiriman ganda melalui pengecekan log Notifikasi
 * serta mencatat seluruh riwayat pengiriman ke tabel Notifikasi.
 */
export async function kirimNotifUpdateKomplainPelanggan(params: {
  tiketId: number;
  pelangganId: number;
  namaPelanggan: string;
  noTelepon: string | null | undefined;
  status: string;
  tanggapan?: string | null;
  tenantId?: string | null;
  dedupSelesai?: boolean;
  namaMitra?: string;
  baseUrl?: string;
}): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  if (!isWaEnabled() || !params.noTelepon) {
    return { sent: false, skipped: true };
  }

  const tenantDispatch = await resolveTenantWaDispatch(params.tenantId, "cs");
  if (!tenantDispatch.autoSend) {
    return { sent: false, skipped: true };
  }

  const normalizedStatus = params.status === "diproses" ? "proses" : params.status;
  const isSelesai = normalizedStatus === "selesai";
  const judul = isSelesai
    ? buildKomplainSelesaiNotifJudul(params.tiketId)
    : `Pembaruan Status Pengaduan #KMP-${params.tiketId}`;
  const tipe = isSelesai ? "komplain_selesai" : "komplain_update";

  if (isSelesai && params.dedupSelesai !== false) {
    try {
      const cutoff = new Date(Date.now() - KOMPLAIN_SELESAI_DEDUP_MS);
      const alreadySent = await prisma.notifikasi.findFirst({
        where: {
          tipe: "komplain_selesai",
          status: "terkirim",
          createdAt: { gte: cutoff },
          OR: [
            { judul },
            {
              AND: [
                { pelangganId: params.pelangganId },
                { judul: { contains: `#KMP-${params.tiketId}` } },
              ],
            },
          ],
        },
        select: { id: true },
      });
      if (alreadySent) {
        return { sent: false, skipped: true };
      }
    } catch (errCheck) {
      console.warn("[Komplain Notif] Gagal cek dedup notifikasi:", errCheck);
    }
  }

  let resolvedNamaMitra = params.namaMitra;
  let resolvedBaseUrl = params.baseUrl;
  if (params.tenantId && (!resolvedNamaMitra || !resolvedBaseUrl)) {
    const cached = [...KNOWN_TENANTS, ...getAllCachedTenants()].find(
      (t) => t.id === params.tenantId
    );
    if (cached) {
      resolvedNamaMitra = resolvedNamaMitra || cached.branding?.namaMitra || cached.namaMitra;
      const host = cached.primaryDomain || cached.domains?.[0];
      if (host && !resolvedBaseUrl) resolvedBaseUrl = `https://${host}`;
    } else {
      try {
        const row = await (prisma as any).tenant?.findUnique?.({
          where: { id: params.tenantId },
          select: { namaMitra: true, customDomain: true, subdomain: true },
        });
        if (row) {
          resolvedNamaMitra = resolvedNamaMitra || row.namaMitra;
          const host = row.customDomain || row.subdomain;
          if (host && !resolvedBaseUrl) resolvedBaseUrl = `https://${host}`;
        }
      } catch {
        // fallback ke default bila tabel tenant tidak dimock
      }
    }
  }

  const pesan = templateUpdateKomplainPelanggan({
    tiketId: params.tiketId,
    namaPelanggan: params.namaPelanggan,
    status: normalizedStatus,
    tanggapan: params.tanggapan,
    namaMitra: resolvedNamaMitra,
    baseUrl: resolvedBaseUrl,
  });

  const hasil = await kirimWhatsApp(
    params.noTelepon,
    pesan,
    tenantDispatch.apiKey ? { apiKey: tenantDispatch.apiKey } : undefined
  );

  try {
    await prisma.notifikasi.create({
      data: {
        tipe,
        judul,
        pesan,
        penerima: params.noTelepon,
        status: hasil.ok ? "terkirim" : "gagal",
        error: hasil.error,
        dikirimPada: hasil.ok ? new Date() : null,
        pelangganId: params.pelangganId,
        tenantId: params.tenantId ?? null,
      },
    });
  } catch (errLog) {
    console.error("[Komplain Notif] Gagal simpan log Notifikasi:", errLog);
  }

  return { sent: hasil.ok, error: hasil.error };
}
