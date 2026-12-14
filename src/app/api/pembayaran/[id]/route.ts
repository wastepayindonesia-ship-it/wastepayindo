import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { recordCommissionLedgerTx } from "@/lib/commission";
import { getPetugasKelurahan } from "@/lib/scope";
import {
  buildTagihanWa,
  isWaEnabled,
  kirimNotifikasi,
  kirimReportOwner,
  sudahKirimWa,
  templateLaporanPembayaranOwner,
  templatePembayaranDiterima,
  templatePembayaranGagal,
} from "@/lib/wa";
import { hitungRincian, labelMetodePembayaran } from "@/lib/invoice";
import { handleTenantError, TenantIsolationError } from "@/lib/tenant";
import { withTenantRequest } from "@/lib/tenant/authorized-request";

class PaymentConflictError extends Error {}

type Params = { params: Promise<{ id: string }> };

/**
 * Ambil detail pembayaran beserta bukti bayar jika ada.
 * GET /api/pembayaran/[id]
 */
export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const numId = parseInt(id, 10);
  if (!Number.isInteger(numId)) {
    return NextResponse.json({ error: "ID pembayaran tidak valid" }, { status: 400 });
  }

  try {
    // D3.3: baca pembayaran di dalam transaksi ber-`app.current_tenant_id`.
    // Baris tenant lain (atau tanpa tenant) tidak terlihat karena RLS, bukan
    // hanya karena filter WHERE.
    const result = await withTenantRequest(request, "petugas", async (tx, context) => {
      const pembayaran = await tx.pembayaran.findFirst({
        where: { id: numId, tenantId: context.tenantId },
        include: {
          pelanggan: {
            select: {
              id: true,
              nama: true,
              kodePelanggan: true,
              noTelepon: true,
              alamat: true,
              kelurahanId: true,
            },
          },
          tagihan: {
            select: {
              id: true,
              noInvoice: true,
              bulan: true,
              tahun: true,
              jumlah: true,
              denda: true,
              status: true,
            },
          },
          verifiedBy: { select: { id: true, nama: true, role: true } },
        },
      });

      if (!pembayaran) return null;

      // Scope kelurahan wajib; scope kosong tidak memberikan akses.
      if (context.role === "petugas") {
        const kelurahanId = await getPetugasKelurahan(context.user.id, tx);
        if (!kelurahanId || pembayaran.pelanggan.kelurahanId !== kelurahanId) return null;
      }
      return pembayaran;
    });

    if (!result.ok) return result.response;
    if (!result.data) {
      return NextResponse.json({ error: "Pembayaran tidak ditemukan" }, { status: 404 });
    }
    const pembayaran = result.data;

    let normalizedBukti = pembayaran.buktiBayar;
    if (normalizedBukti) {
      const trimmed = normalizedBukti.trim();
      const isBase64Payload =
        trimmed.startsWith("data:image/") ||
        trimmed.startsWith("/9j/") ||
        trimmed.startsWith("/9j+") ||
        (!trimmed.startsWith("/") && !trimmed.startsWith("http") && trimmed.length > 200);

      if (trimmed.startsWith("uploads/")) {
        normalizedBukti = `/${trimmed}`;
      } else if (isBase64Payload) {
        normalizedBukti = `/api/pembayaran/${pembayaran.id}/bukti`;
      }
    }

    return NextResponse.json({ ...pembayaran, buktiBayar: normalizedBukti });
  } catch (error) {
    if (error instanceof TenantIsolationError) return handleTenantError(error);
    console.error("Gagal mengambil detail pembayaran:", error);
    return NextResponse.json({ error: "Gagal mengambil data pembayaran" }, { status: 500 });
  }
}

/**
 * Verifikasi/tolak pembayaran non-tunai (pending).
 * PUT  /api/pembayaran/[id]  { status: "terverifikasi" | "ditolak", catatan? }
 * DELETE /api/pembayaran/[id] — hapus pembayaran & batalkan status lunas jika perlu
 */
export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  const numId = parseInt(id, 10);
  if (!Number.isInteger(numId)) {
    return NextResponse.json({ error: "ID pembayaran tidak valid" }, { status: 400 });
  }

  let status: "terverifikasi" | "ditolak";
  let catatan: string | undefined;
  try {
    const body = await request.json();
    status = body?.status;
    catatan = body?.catatan;
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }

  if (!["terverifikasi", "ditolak"].includes(status)) {
    return NextResponse.json({ error: "Status harus terverifikasi atau ditolak" }, { status: 400 });
  }

  try {
    const result = await withTenantRequest(request, "admin", async (tx, context) => {
      const pembayaran = await tx.pembayaran.findFirst({
        where: { id: numId, tenantId: context.tenantId },
        include: { pelanggan: { select: { kelurahanId: true } } },
      });
      if (!pembayaran) return { kind: "not_found" as const };

      if (pembayaran.status !== "pending") {
        return { kind: "bad_state" as const, status: pembayaran.status };
      }

      // Pembayaran gateway (Duitku) diverifikasi otomatis via callback/live-check.
      // Penolakan manual ("ditolak") tetap diizinkan untuk checkout yang ditinggalkan.
      if (pembayaran.metode.startsWith("duitku") && status === "terverifikasi") {
        return { kind: "gateway" as const };
      }

      if (status === "terverifikasi") {
        // Claim invoice first. Concurrent approvals serialize on this row;
        // a second payment must not become verified for an already-paid invoice.
        const claimed = await tx.tagihan.updateMany({
          where: {
            id: pembayaran.tagihanId,
            status: { in: ["belum_bayar", "tunggakan"] },
            deletedAt: null,
            ...(pembayaran.tenantId ? { tenantId: pembayaran.tenantId } : {}),
          },
          data: { status: "lunas", tanggalLunas: new Date() },
        });
        if (claimed.count !== 1) {
          throw new PaymentConflictError("Tagihan sudah lunas, dibatalkan, atau dihapus");
        }
        const tagihan = await tx.tagihan.findUniqueOrThrow({ where: { id: pembayaran.tagihanId } });
        if (!Number.isFinite(pembayaran.jumlah) ||
            pembayaran.jumlah < hitungRincian(tagihan.jumlah, tagihan.denda).total) {
          throw new PaymentConflictError("Nominal pembayaran tidak memenuhi tagihan terbaru");
        }
      }

      const claimedPayment = await tx.pembayaran.updateMany({
        where: { id: pembayaran.id, status: "pending" },
        data: {
          status,
          catatan: catatan || pembayaran.catatan,
          verifiedById: context.user.id,
        },
      });
      if (claimedPayment.count !== 1) {
        throw new PaymentConflictError("Pembayaran sudah diproses; muat ulang data");
      }

      if (status === "terverifikasi") {
        // Pencatatan komisi WAJIB berada di transaksi yang sama dengan klaim
        // tagihan. Kegagalannya tidak ditelan: lebih baik verifikasi gagal
        // daripada pembayaran tercatat tanpa jejak komisi (financial integrity).
        const tagihanInfo = await tx.tagihan.findUniqueOrThrow({
          where: { id: pembayaran.tagihanId },
          select: {
            jumlah: true,
            tenantId: true,
            pelanggan: { select: { tenantId: true, sumberAkuisisi: true, komisiRate: true } },
          },
        });
        const effectiveTenantId =
          pembayaran.tenantId ??
          tagihanInfo?.tenantId ??
          tagihanInfo?.pelanggan?.tenantId ??
          context.tenantId;
        if (effectiveTenantId && effectiveTenantId === context.tenantId) {
          await recordCommissionLedgerTx(tx, {
            tenantId: effectiveTenantId,
            pembayaranId: pembayaran.id,
            tarif: tagihanInfo.jumlah,
            sumberAkuisisi: tagihanInfo.pelanggan?.sumberAkuisisi,
            komisiRateOverride: tagihanInfo.pelanggan?.komisiRate,
            isOnlinePoolPayment: false,
            metodeLabel: pembayaran.metode,
          });
        }
      }

      const updated = await tx.pembayaran.findUniqueOrThrow({ where: { id: pembayaran.id } });

      // Data untuk notifikasi pasca-commit (dibaca di dalam transaksi, agar
      // tidak ada panggilan jaringan selama transaksi berlangsung).
      const tagihanWa = await tx.tagihan.findFirst({
        where: { id: pembayaran.tagihanId },
        include: {
          pelanggan: { select: { id: true, nama: true, noTelepon: true, kodePelanggan: true } },
        },
      });

      let duplikatWaGagal = false;
      if (status === "ditolak" && tagihanWa && tagihanWa.status !== "lunas" && tagihanWa.pelanggan.noTelepon) {
        const kataKunci = tagihanWa.noInvoice || `#${tagihanWa.id}`;
        duplikatWaGagal = await sudahKirimWa("pembayaran_gagal", tagihanWa.pelanggan.id, kataKunci, { tx });
      }

      await logAudit(
        "update",
        "Pembayaran",
        pembayaran.id,
        {
          status: pembayaran.status,
          jumlah: pembayaran.jumlah,
          metode: pembayaran.metode,
          tagihanId: pembayaran.tagihanId,
          pelangganId: pembayaran.pelangganId,
          catatan: pembayaran.catatan,
        },
        {
          status,
          catatan: catatan || pembayaran.catatan,
          verifiedById: context.user.id,
        },
        { tx, tenantId: context.tenantId }
      );

      return {
        kind: "ok" as const,
        pembayaran: updated,
        previous: pembayaran,
        tagihan: tagihanWa,
        duplikatWaGagal,
        tenantId: context.tenantId,
      };
    });

    if (!result.ok) return result.response;

    const outcome = result.data;
    if (outcome.kind === "not_found") {
      return NextResponse.json({ error: "Pembayaran tidak ditemukan" }, { status: 404 });
    }
    if (outcome.kind === "bad_state") {
      return NextResponse.json({ error: `Pembayaran sudah ${outcome.status}` }, { status: 400 });
    }
    if (outcome.kind === "gateway") {
      return NextResponse.json(
        { error: "Pembayaran gateway diverifikasi otomatis oleh sistem — gunakan Cek Status Live" },
        { status: 400 }
      );
    }

    const { pembayaran, previous, tagihan, duplikatWaGagal } = outcome;

    // Efek eksternal (WhatsApp) SETELAH commit — transaksi tidak menahan I/O jaringan.
    if ((status === "terverifikasi" || status === "ditolak") && isWaEnabled() && tagihan?.pelanggan) {
      try {
        const labelMetode = labelMetodePembayaran(previous.metode);

        if (tagihan.pelanggan.noTelepon) {
          const tWa = buildTagihanWa(
            {
              noInvoice: tagihan.noInvoice,
              bulan: tagihan.bulan,
              tahun: tagihan.tahun,
              jumlah: tagihan.jumlah,
              denda: tagihan.denda,
              jatuhTempo: tagihan.jatuhTempo,
            },
            tagihan.pelanggan.nama
          );

          if (status === "terverifikasi") {
            const totalBayar = previous.jumlah || tagihan.jumlah;
            const adminGateway = Math.max(0, totalBayar - tagihan.jumlah);
            const templateData = await templatePembayaranDiterima(tWa, labelMetode, {
              pokok: tagihan.jumlah,
              biayaAdmin: adminGateway,
              totalBayar: totalBayar,
            });
            await kirimNotifikasi({
              tipe: "pembayaran_diterima",
              ...templateData,
              pelangganId: tagihan.pelanggan.id,
              noTelepon: tagihan.pelanggan.noTelepon,
              tenantId: outcome.tenantId,
            });
          } else if (tagihan.status !== "lunas" && !duplikatWaGagal) {
            const templateData = await templatePembayaranGagal(tWa);
            await kirimNotifikasi({
              tipe: "pembayaran_gagal",
              ...templateData,
              pelangganId: tagihan.pelanggan.id,
              noTelepon: tagihan.pelanggan.noTelepon,
              tenantId: outcome.tenantId,
            });
          }
        }

        if (status === "terverifikasi") {
          const tOwner = await templateLaporanPembayaranOwner({
            noInvoice: tagihan.noInvoice || `#${tagihan.id}`,
            namaPelanggan: tagihan.pelanggan.nama,
            kodePelanggan: tagihan.pelanggan.kodePelanggan,
            nominal: previous.jumlah,
            metode: labelMetode,
            waktu: new Date(),
            keterangan: catatan || previous.catatan || undefined,
          });
          await kirimReportOwner({
            tipe: "laporan_pembayaran_owner",
            judul: tOwner.judul,
            pesan: tOwner.pesan,
            pelangganId: tagihan.pelanggan.id,
          });
        }
      } catch {
        // Kegagalan kirim WA tidak menggagalkan verifikasi
      }
    }

    return NextResponse.json(pembayaran);
  } catch (error) {
    if (error instanceof TenantIsolationError) return handleTenantError(error);
    if (error instanceof PaymentConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("Gagal memproses verifikasi pembayaran:", error);
    return NextResponse.json({ error: "Gagal memproses pembayaran" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const numId = parseInt(id, 10);
  if (!Number.isInteger(numId)) {
    return NextResponse.json({ error: "ID pembayaran tidak valid" }, { status: 400 });
  }

  try {
    const result = await withTenantRequest(request, "admin", async (tx, context) => {
      const pembayaran = await tx.pembayaran.findFirst({
        where: { id: numId, tenantId: context.tenantId },
      });
      if (!pembayaran) return { kind: "not_found" as const };

      // Jangan izinkan hapus pembayaran gateway (Duitku) yang sudah terverifikasi:
      // uang sudah settle di merchant — menghapusnya bikin selisih kas tanpa reversal.
      if (pembayaran.metode.startsWith("duitku") && pembayaran.status === "terverifikasi") {
        return { kind: "gateway" as const };
      }

      await tx.pembayaran.delete({ where: { id: pembayaran.id } });

      // Jika ini pembayaran terakhir yang melunasi tagihan, kembalikan status tagihan
      if (pembayaran.status === "terverifikasi") {
        const lain = await tx.pembayaran.count({
          where: { tagihanId: pembayaran.tagihanId, status: "terverifikasi" },
        });
        if (lain === 0) {
          await tx.tagihan.update({
            where: { id: pembayaran.tagihanId },
            data: { status: "belum_bayar", tanggalLunas: null },
          });
        }
      }

      await logAudit(
        "delete",
        "Pembayaran",
        pembayaran.id,
        {
          id: pembayaran.id,
          status: pembayaran.status,
          jumlah: pembayaran.jumlah,
          metode: pembayaran.metode,
          tagihanId: pembayaran.tagihanId,
          pelangganId: pembayaran.pelangganId,
          tanggal: pembayaran.tanggal,
          createdAt: pembayaran.createdAt,
        },
        undefined,
        { tx, tenantId: context.tenantId }
      );

      return { kind: "ok" as const };
    });

    if (!result.ok) return result.response;
    if (result.data.kind === "not_found") {
      return NextResponse.json({ error: "Pembayaran tidak ditemukan" }, { status: 404 });
    }
    if (result.data.kind === "gateway") {
      return NextResponse.json(
        { error: "Pembayaran gateway yang sudah terverifikasi tidak bisa dihapus — hubungi admin untuk reversal" },
        { status: 400 }
      );
    }

    return NextResponse.json({ message: "Pembayaran dihapus" });
  } catch (error) {
    if (error instanceof TenantIsolationError) return handleTenantError(error);
    console.error("Gagal menghapus pembayaran:", error);
    return NextResponse.json({ error: "Gagal menghapus pembayaran" }, { status: 500 });
  }
}
