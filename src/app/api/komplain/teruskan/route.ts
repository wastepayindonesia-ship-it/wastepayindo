import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  isWaEnabled,
  kirimWhatsApp,
  resolveTenantWaDispatch,
  templateDisposisiKomplainPetugas,
} from "@/lib/wa";
import { formatTanggalWaktuIndo } from "@/lib/invoice-format";
import { generateKomplainToken } from "@/lib/komplain-token";
import { getDefaultMapToken } from "@/lib/tv-token";
import {
  assertTenantOwnership,
  buildTenantFilter,
  getTenantFromRequest,
  handleTenantError,
  requireTenantContext,
  TenantIsolationError,
} from "@/lib/tenant";

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "kasir");
  if (!ctxResult.success) {
    return ctxResult.response;
  }
  const { context } = ctxResult;
  const session = context.user;

  try {
    const body = await request.json();
    const {
      komplainId,
      targetPhone,
      targetName,
      catatanAdmin,
      sendViaGateway = true,
      autoUpdateStatus = true,
    } = body;

    if (!komplainId || !targetPhone) {
      return NextResponse.json(
        { error: "komplainId dan targetPhone wajib diisi" },
        { status: 400 }
      );
    }

    const id = Number(komplainId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json(
        { error: "komplainId harus berupa bilangan bulat positif" },
        { status: 400 }
      );
    }

    const komplain = await prisma.komplain.findFirst({
      where: {
        id,
        ...buildTenantFilter(context.tenantId, context.isPilot),
      },
      include: {
        pelanggan: {
          select: {
            id: true,
            nama: true,
            alamat: true,
            noTelepon: true,
            kodePelanggan: true,
            latitude: true,
            longitude: true,
            patokanLokasi: true,
            rtRw: true,
            kelurahan: { select: { nama: true } },
            wilayah: { select: { nama: true, zona: { select: { nama: true } } } },
          },
        },
      },
    });

    assertTenantOwnership(komplain, context.tenantId, "Komplain", context.isPilot);
    if (!context.isPilot && !komplain.tenantId) {
      throw new TenantIsolationError(
        403,
        "Akses ditolak: Komplain bukan milik organisasi tenant Anda."
      );
    }

    const p = komplain.pelanggan;
    const labelJenis =
      komplain.jenis === "tidak_diangkut"
        ? "Sampah Tidak Diangkut"
        : komplain.jenis === "sampah_menumpuk"
        ? "Sampah Menumpuk"
        : "Kendala / Lainnya";

    const googleMapsUrl =
      p.latitude && p.longitude
        ? `https://www.google.com/maps?q=${p.latitude},${p.longitude}`
        : null;

    const zonaWilayah =
      p.wilayah?.zona?.nama ||
      (p.wilayah?.nama ? `${p.wilayah.nama} (${p.kelurahan?.nama || ""})` : null) ||
      p.kelurahan?.nama ||
      p.rtRw ||
      "-";

    // Lembar Peta PDF & Foto Rumah per Pelanggan (dengan Token Map Resmi)
    const mapToken = getDefaultMapToken();
    const tenantReqCtx = await getTenantFromRequest(request);
    const tenantDomainHost = context.tenant.primaryDomain || context.tenant.domains?.[0];
    const baseUrl =
      tenantReqCtx.isValid && !tenantReqCtx.isCore
        ? tenantReqCtx.baseUrl
        : tenantDomainHost
        ? `https://${tenantDomainHost}`
        : "https://upsheru.com";
    const petaPdfUrl = `${baseUrl}/api/pelanggan/${p.id}/peta-pdf?t=${encodeURIComponent(mapToken)}`;
    const fotoKeluhanUrl = komplain.foto ? `${baseUrl}${komplain.foto}` : null;
    const komplainToken = generateKomplainToken(komplain.id, p.id);
    const selesaiUrl = `${baseUrl}/k/${komplain.id}?t=${komplainToken}`;

    // Format pesan disposisi WhatsApp
    const { judul, pesan } = templateDisposisiKomplainPetugas({
      idKomplain: komplain.id,
      namaPetugas: targetName || "Petugas Lapangan",
      namaPelanggan: p.nama,
      kodePelanggan: p.kodePelanggan,
      noTeleponPelanggan: p.noTelepon,
      alamatPelanggan: p.alamat,
      patokanLokasi: p.patokanLokasi,
      zonaWilayah,
      googleMapsUrl,
      petaPdfUrl,
      fotoKeluhanUrl,
      jenisKomplain: labelJenis,
      deskripsi: komplain.deskripsi,
      catatanAdmin: catatanAdmin || undefined,
      waktuKomplain: komplain.createdAt,
      selesaiUrl,
    });

    let statusGateway: "terkirim" | "gagal" | "skipped" = "skipped";
    let gatewayError: string | undefined;

    // Kirim langsung via Fonnte Gateway jika diminta dan gateway aktif
    const targetTenantId = komplain.tenantId || context.tenantId;
    const tenantDispatch = sendViaGateway
      ? await resolveTenantWaDispatch(targetTenantId, "cs")
      : { autoSend: false, apiKey: undefined };

    if (sendViaGateway && isWaEnabled() && tenantDispatch.autoSend) {
      try {
        const hasil = await kirimWhatsApp(
          targetPhone,
          pesan,
          tenantDispatch.apiKey ? { apiKey: tenantDispatch.apiKey } : undefined
        );
        if (hasil.ok) {
          statusGateway = "terkirim";
        } else {
          statusGateway = "gagal";
          gatewayError = hasil.error;
        }

        // Catat ke tabel Notifikasi
        await prisma.notifikasi.create({
          data: {
            tipe: "komplain_diteruskan",
            judul,
            pesan,
            penerima: targetPhone,
            status: statusGateway,
            error: gatewayError,
            dikirimPada: statusGateway === "terkirim" ? new Date() : null,
            pelangganId: p.id,
            tenantId: targetTenantId,
            createdById: session.id,
          },
        });
      } catch (err) {
        statusGateway = "gagal";
        gatewayError = err instanceof Error ? err.message : "Gagal kirim via gateway";
      }
    }

    // Update status komplain menjadi "proses" jika dipilih
    let newStatus = komplain.status;
    let newTanggapan = komplain.tanggapan;
    if (autoUpdateStatus) {
      const nowStr = formatTanggalWaktuIndo(new Date());
      const catatanTanggapan = `[${nowStr}] Diteruskan ke ${targetName || targetPhone}${
        catatanAdmin ? `: "${catatanAdmin}"` : ""
      }`;

      newTanggapan = komplain.tanggapan
        ? `${komplain.tanggapan}\n${catatanTanggapan}`
        : catatanTanggapan;

      // Ubah status ke proses jika masih baru
      if (komplain.status === "baru") {
        newStatus = "proses";
      }

      await prisma.komplain.update({
        where: { id: komplain.id },
        data: {
          status: newStatus,
          tanggapan: newTanggapan,
        },
      });

      await logAudit(
        "update",
        "Komplain",
        komplain.id,
        { status: komplain.status, tanggapan: komplain.tanggapan },
        { status: newStatus, tanggapan: newTanggapan, diteruskanKe: targetName || targetPhone }
      );
    }

    // Link wa.me jika target adalah nomor HP individu
    let linkWaMe: string | null = null;
    if (!targetPhone.includes("@g.us")) {
      const cleanPhone = targetPhone.replace(/[^\d]/g, "").replace(/^0/, "62");
      linkWaMe = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(pesan)}`;
    }

    return NextResponse.json({
      ok: true,
      komplainId: komplain.id,
      pesan,
      linkWaMe,
      statusGateway,
      gatewayError,
      statusKomplain: newStatus,
      tanggapan: newTanggapan,
    });
  } catch (err) {
    if (err instanceof TenantIsolationError) {
      return handleTenantError(err);
    }
    console.error("[Teruskan Komplain] Error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat memproses disposisi komplain" },
      { status: 500 }
    );
  }
}
