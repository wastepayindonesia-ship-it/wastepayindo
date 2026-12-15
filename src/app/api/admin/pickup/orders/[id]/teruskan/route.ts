import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import {
  isWaEnabled,
  kirimWhatsApp,
  resolveTenantWaDispatch,
} from "@/lib/wa";
import {
  assertTenantOwnership,
  getTenantFromRequest,
  handleTenantError,
  requireTenantContext,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";
import {
  buildPickupCustomerAssignMessage,
  buildPickupForwardMessage,
  buildWaMeLink,
  resolveEffectiveAmount,
} from "@/lib/pickup-helpers";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctxResult = await requireTenantContext(request, "admin");
    if (!ctxResult.success) {
      return ctxResult.response;
    }
    const { context, db } = ctxResult;
    const session = context.user;

    const { id } = await params;
    const orderId = Number(id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return NextResponse.json(
        { ok: false, error: "ID pesanan tidak valid" },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const body = await request.json();
    const {
      targetPhone,
      targetName,
      catatanAdmin,
      sendViaGateway = true,
      autoAssignStatus = true,
      notifyCustomer = false,
      petugasId,
      kendaraanId,
    } = body;

    if (!targetPhone || !String(targetPhone).trim()) {
      return NextResponse.json(
        { ok: false, error: "Nomor / ID tujuan WhatsApp wajib diisi" },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const existing = await db.pesananPickup.findUnique({
      where: { id: orderId },
      include: {
        kategoriPickup: true,
        petugas: { select: { id: true, nama: true, noTelepon: true } },
        kendaraan: { select: { id: true, nama: true, jenis: true, platNomor: true } },
      },
    });

    assertTenantOwnership(existing, context.tenantId, "Pesanan Pickup", context.isPilot);
    if (!context.isPilot && !context.isCore && !existing.tenantId) {
      throw new TenantIsolationError(
        403,
        "Akses ditolak: Pesanan pickup bukan milik organisasi tenant Anda."
      );
    }

    // Jika request sekaligus menetapkan petugas / kendaraan baru
    let resolvedPetugas = existing.petugas;
    let resolvedKendaraan = existing.kendaraan;
    const updateData: Record<string, any> = {};

    if (petugasId !== undefined && petugasId !== null && petugasId !== "") {
      const pid = Number(petugasId);
      if (!Number.isInteger(pid) || pid <= 0) {
        return NextResponse.json(
          { ok: false, error: "ID petugas tidak valid" },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      const p = await db.petugas.findUnique({
        where: { id: pid },
        select: { id: true, nama: true, noTelepon: true, tenantId: true },
      });
      assertTenantOwnership(p, context.tenantId, "Petugas", context.isPilot);
      resolvedPetugas = { id: p.id, nama: p.nama, noTelepon: p.noTelepon };
      updateData.petugasId = p.id;
    }

    if (kendaraanId !== undefined && kendaraanId !== null && kendaraanId !== "") {
      const kid = Number(kendaraanId);
      if (!Number.isInteger(kid) || kid <= 0) {
        return NextResponse.json(
          { ok: false, error: "ID kendaraan tidak valid" },
          { status: 400, headers: buildCorsHeaders(request) }
        );
      }
      const k = await db.kendaraan.findUnique({
        where: { id: kid },
        select: { id: true, nama: true, jenis: true, platNomor: true, tenantId: true },
      });
      assertTenantOwnership(k, context.tenantId, "Kendaraan", context.isPilot);
      resolvedKendaraan = { id: k.id, nama: k.nama, jenis: k.jenis, platNomor: k.platNomor };
      updateData.kendaraanId = k.id;
    }

    if (catatanAdmin !== undefined && String(catatanAdmin).trim()) {
      updateData.catatanPetugas = String(catatanAdmin).trim();
    }

    if (
      autoAssignStatus &&
      ["menunggu_konfirmasi", "dikonfirmasi"].includes(existing.status) &&
      (resolvedPetugas?.id || updateData.petugasId)
    ) {
      updateData.status = "ditugaskan";
    }

    const tenantReqCtx = await getTenantFromRequest(request);
    const tenantDomainHost = context.tenant.primaryDomain || context.tenant.domains?.[0];
    const baseUrl =
      tenantReqCtx.isValid && !tenantReqCtx.isCore
        ? tenantReqCtx.baseUrl
        : tenantDomainHost
        ? `https://${tenantDomainHost}`
        : "https://wastepay.id";

    const fotoSampahUrl = existing.fotoSampah
      ? existing.fotoSampah.startsWith("http")
        ? existing.fotoSampah
        : `${baseUrl}${existing.fotoSampah}`
      : null;

    const armadaLabel = resolvedKendaraan
      ? `${resolvedKendaraan.nama}${resolvedKendaraan.platNomor ? ` (${resolvedKendaraan.platNomor})` : ""}`
      : null;

    const trackingUrl = `${baseUrl}/pickup/order/${encodeURIComponent(existing.noOrder)}`;
    const driverAppUrl = `${baseUrl}/m/pickup`;

    const { judul, pesan } = buildPickupForwardMessage({
      noOrder: existing.noOrder,
      targetName: String(targetName || resolvedPetugas?.nama || "Tim Armada").trim(),
      namaMitra: context.tenant.branding?.namaMitra || context.tenant.namaMitra,
      kategoriNama: existing.kategoriPickup?.nama || "Pickup Sampah",
      estimasiMuatan: existing.estimasiMuatan,
      tanggalJemput: existing.tanggalJemput,
      waktuJemput: existing.waktuJemput,
      namaPemesan: existing.namaPemesan,
      noTeleponPemesan: existing.noTelepon,
      alamat: existing.alamat,
      patokan: existing.patokan,
      kelurahan: existing.kelurahan,
      kecamatan: existing.kecamatan,
      latitude: existing.latitude,
      longitude: existing.longitude,
      fotoSampahUrl,
      estimasiBiaya: existing.estimasiBiaya,
      biayaFinal: existing.biayaFinal,
      metodeBayar: existing.metodeBayar,
      metodeBayarAktual: existing.metodeBayarAktual,
      statusBayar: existing.statusBayar,
      armadaLabel,
      catatanAdmin: catatanAdmin ? String(catatanAdmin).trim() : existing.catatanPetugas,
      driverAppUrl,
      trackingUrl,
    });

    const targetTenantId = existing.tenantId || context.tenantId;
    const cleanTargetPhone = String(targetPhone).trim();
    const tenantDispatch = sendViaGateway
      ? await resolveTenantWaDispatch(targetTenantId, "cs")
      : { autoSend: false, apiKey: undefined };

    let statusGateway: "terkirim" | "gagal" | "skipped" = "skipped";
    let gatewayError: string | undefined;

    if (sendViaGateway && isWaEnabled() && tenantDispatch.autoSend) {
      try {
        const hasil = await kirimWhatsApp(
          cleanTargetPhone,
          pesan,
          tenantDispatch.apiKey ? { apiKey: tenantDispatch.apiKey } : undefined
        );
        if (hasil.ok) {
          statusGateway = "terkirim";
        } else {
          statusGateway = "gagal";
          gatewayError = hasil.error;
        }
      } catch (err) {
        statusGateway = "gagal";
        gatewayError = err instanceof Error ? err.message : "Gagal kirim via gateway";
      }

      await db.notifikasi.create({
        data: {
          tipe: "pickup_diteruskan",
          judul,
          pesan,
          penerima: cleanTargetPhone,
          status: statusGateway,
          error: gatewayError,
          dikirimPada: statusGateway === "terkirim" ? new Date() : null,
          pelangganId: existing.pelangganId,
          tenantId: targetTenantId,
          createdById: session.id,
        },
      });
    }

    // Opsional: kirim notifikasi penugasan ke pemesan
    let customerGatewayStatus: "terkirim" | "gagal" | "skipped" = "skipped";
    const customerMsg = buildPickupCustomerAssignMessage({
      noOrder: existing.noOrder,
      namaPemesan: existing.namaPemesan,
      namaMitra: context.tenant.branding?.namaMitra || context.tenant.namaMitra,
      kategoriNama: existing.kategoriPickup?.nama || "Pickup Sampah",
      tanggalJemput: existing.tanggalJemput,
      waktuJemput: existing.waktuJemput,
      petugasNama: resolvedPetugas?.nama,
      petugasPhone: resolvedPetugas?.noTelepon,
      armadaLabel,
      nominal: resolveEffectiveAmount(existing),
      statusBayar: existing.statusBayar,
      trackingUrl,
    });

    if (notifyCustomer && existing.noTelepon && sendViaGateway && isWaEnabled() && tenantDispatch.autoSend) {
      try {
        const resCust = await kirimWhatsApp(
          existing.noTelepon,
          customerMsg.pesan,
          tenantDispatch.apiKey ? { apiKey: tenantDispatch.apiKey } : undefined
        );
        customerGatewayStatus = resCust.ok ? "terkirim" : "gagal";
        await db.notifikasi.create({
          data: {
            tipe: "pickup_update_warga",
            judul: customerMsg.judul,
            pesan: customerMsg.pesan,
            penerima: existing.noTelepon,
            status: customerGatewayStatus,
            error: resCust.ok ? null : resCust.error,
            dikirimPada: resCust.ok ? new Date() : null,
            pelangganId: existing.pelangganId,
            tenantId: targetTenantId,
            createdById: session.id,
          },
        });
      } catch {
        customerGatewayStatus = "gagal";
      }
    }

    updateData.lastForwardedAt = new Date();
    updateData.lastForwardedTo = String(targetName || cleanTargetPhone).trim();

    const updated = await db.pesananPickup.update({
      where: { id: existing.id },
      data: updateData,
      include: {
        kategoriPickup: true,
        petugas: { select: { id: true, nama: true, noTelepon: true } },
        kendaraan: { select: { id: true, nama: true, jenis: true, platNomor: true } },
      },
    });

    await logAudit(
      "update",
      "PesananPickup",
      existing.id,
      { status: existing.status, petugasId: existing.petugasId, lastForwardedTo: existing.lastForwardedTo },
      {
        status: updated.status,
        petugasId: updated.petugasId,
        lastForwardedTo: updated.lastForwardedTo,
        statusGateway,
      }
    );

    return NextResponse.json(
      {
        ok: true,
        orderId: existing.id,
        pesan,
        linkWaMe: buildWaMeLink(cleanTargetPhone, pesan),
        customerLinkWaMe: buildWaMeLink(existing.noTelepon, customerMsg.pesan),
        statusGateway,
        gatewayError,
        customerGatewayStatus,
        data: updated,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("[Teruskan Pickup] Error:", error);
    return NextResponse.json(
      { ok: false, error: "Terjadi kesalahan saat meneruskan detail pesanan pickup" },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
