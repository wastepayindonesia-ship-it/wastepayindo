import { NextResponse } from "next/server";
import { getBrandConfig } from "@/lib/brand";
import { getDuitkuTransactionStatus } from "@/lib/duitku";
import { resolveTenantPaymentSettings } from "@/lib/duitku-tenant";
import {
  assertTenantOwnership,
  getTenantDb,
  getTenantFromRequest,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";
import {
  buildCorsHeaders,
  handleCorsPreflight,
} from "@/lib/server/wastepay-backend-core-services";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ noOrder: string }> }
) {
  try {
    const tenantCtx = await getTenantFromRequest(request);
    if (!tenantCtx.isValid || tenantCtx.isCore) {
      return NextResponse.json(
        { ok: false, error: "Portal status pesanan hanya tersedia pada domain mitra operasional." },
        { status: 403, headers: buildCorsHeaders(request) }
      );
    }

    const db = getTenantDb(tenantCtx.tenant);
    const { noOrder } = await params;
    const decodedNoOrder = decodeURIComponent(noOrder);

    const order = await db.pesananPickup.findUnique({
      where: { noOrder: decodedNoOrder },
      include: {
        kategoriPickup: true,
        petugas: {
          select: {
            id: true,
            nama: true,
            noTelepon: true,
            foto: true,
          },
        },
        kendaraan: {
          select: {
            id: true,
            nama: true,
            jenis: true,
            platNomor: true,
          },
        },
      },
    });

    assertTenantOwnership(order, tenantCtx.tenant.id, "Pesanan Penjemputan", tenantCtx.isPilot);
    if (!tenantCtx.isPilot && !order.tenantId) {
      throw new TenantIsolationError(403, "Pesanan tidak ditemukan pada mitra ini.");
    }

    const paymentSettings = await resolveTenantPaymentSettings(tenantCtx.tenant);
    const { searchParams } = new URL(request.url);
    const duitkuOrderId = searchParams.get("duitkuOrderId")?.trim();

    let currentOrder: typeof order = order;
    if (
      duitkuOrderId &&
      duitkuOrderId.startsWith(`PK-${order.id}-`) &&
      order.statusBayar !== "lunas" &&
      paymentSettings.duitkuAktif
    ) {
      try {
        const st = await getDuitkuTransactionStatus(duitkuOrderId, paymentSettings.gatewayCreds);
        if (st && st.statusCode === "00") {
          const paidAmount = Number(st.amount) || (order.biayaFinal ?? order.estimasiBiaya);
          const refNote = `Lunas Duitku QRIS (${duitkuOrderId}${st.reference ? ` / Ref ${st.reference}` : ""})`;
          const updatedOrder = await db.pesananPickup.update({
            where: { id: order.id },
            data: {
              statusBayar: "lunas",
              metodeBayarAktual: "duitku",
              setoranStatus: "non_tunai",
              jumlahDibayar: paidAmount,
              verifiedPaymentAt: new Date(),
              catatanPetugas: order.catatanPetugas
                ? `${order.catatanPetugas} | ${refNote}`
                : refNote,
            },
            include: {
              kategoriPickup: true,
              petugas: {
                select: { id: true, nama: true, noTelepon: true, foto: true },
              },
              kendaraan: {
                select: { id: true, nama: true, jenis: true, platNomor: true },
              },
            },
          });
          currentOrder = updatedOrder as typeof order;
        }
      } catch {
        // Silent fallback: status remains as-is if gateway check temporarily fails
      }
    }

    let bankName: string | null = paymentSettings.bankName || null;
    let bankAccount: string | null = paymentSettings.bankAccountNumber || null;
    let bankHolder: string | null = paymentSettings.bankAccountHolder || null;
    try {
      const settings = await db.pengaturan.findMany({
        where: {
          key: { in: ["bank_nama", "bank_rekening", "bank_atas_nama"] },
        },
        select: { key: true, value: true },
      });
      for (const s of settings) {
        if (s.key === "bank_nama" && s.value) bankName = s.value;
        if (s.key === "bank_rekening" && s.value) bankAccount = s.value;
        if (s.key === "bank_atas_nama" && s.value) bankHolder = s.value;
      }
    } catch {
      // fallback to TenantPaymentConfig / default branding
    }

    const brand = getBrandConfig();
    const resolvedWhatsapp =
      paymentSettings.whatsappAdmin ||
      tenantCtx.tenant.branding?.whatsappKontak ||
      brand.whatsapp;

    return NextResponse.json(
      {
        ok: true,
        data: currentOrder,
        paymentInfo: {
          namaMitra: tenantCtx.tenant.branding?.namaMitra || tenantCtx.tenant.namaMitra || brand.name,
          whatsappKontak: resolvedWhatsapp,
          duitkuAktif: paymentSettings.duitkuAktif,
          qrisAdminFee: paymentSettings.qrisAdminFee,
          qrisImageUrl: "/qris.png",
          bankName,
          bankAccount,
          bankHolder,
        },
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    if (error instanceof TenantIsolationError) {
      return handleTenantError(error);
    }
    console.error("Error fetching pickup order detail:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memuat detail pesanan." },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
