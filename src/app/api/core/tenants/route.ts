import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, hashPassword } from "@/lib/auth";
import { buildCorsHeaders } from "@/lib/server/wastepay-backend-core-services";
import { KNOWN_TENANTS, registerDynamicTenant, dbTenantToConfig } from "@/lib/tenant";
import { normalizeTenantItem, type TenantListItem } from "@/lib/tenant/contract";
import { allocateMitraSlotInTx, normalizeDepokKecamatan } from "@/lib/depok-kecamatan";
import {
  DEFAULT_COMMISSION_MITRA,
  DEFAULT_COMMISSION_WASTEPAY,
} from "@/lib/commission";

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(request),
  });
}

/**
 * GET: Ambil daftar seluruh tenant aktif dan mitra percontohan
 */
export async function GET(request: Request) {
  const corsHeaders = buildCorsHeaders(request);

  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized: Silakan login untuk mengakses data tenant." },
        { status: 401, headers: corsHeaders }
      );
    }
    if (session.role !== "superadmin") {
      return NextResponse.json(
        { error: "Forbidden: Hanya Super Admin yang berwenang melihat seluruh daftar tenant." },
        { status: 403, headers: corsHeaders }
      );
    }

    const dbTenants = await prisma.tenant.findMany({
      include: {
        domains: true,
      },
      orderBy: { createdAt: "desc" },
    });

    // Sinkronkan ke in-memory cache
    for (const t of dbTenants) {
      registerDynamicTenant(dbTenantToConfig(t));
    }

    // Gabungkan dengan Known Tenants (O2W Hero Core & Pilot) tanpa duplikasi slug
    const knownSlugs = new Set(KNOWN_TENANTS.map((t) => t.slug));
    const dynamicOnly = dbTenants.filter((t) => !knownSlugs.has(t.slug));

    const combined = [
      ...KNOWN_TENANTS.map((t) =>
        normalizeTenantItem({
          id: t.id,
          slug: t.slug,
          namaMitra: t.namaMitra,
          tipe: t.tipe,
          primaryDomain: t.primaryDomain,
          domains: t.domains,
          status: t.status,
          dbType: t.dbConfig.isDedicated ? "dedicated_db" : "central_db",
          isBuiltin: true,
          alamat: t.branding?.alamat || null,
          kota: t.branding?.kota || "Kota Depok",
        })
      ),
      ...dynamicOnly.map((t) =>
        normalizeTenantItem({
          id: t.id,
          slug: t.slug,
          namaMitra: t.namaMitra,
          tipe: t.tipePengelola || "tps3r",
          primaryDomain:
            t.customDomain ||
            t.subdomain ||
            (Array.isArray(t.domains) && t.domains[0]?.domain) ||
            `${t.slug}.wastepay.id`,
          domains: Array.isArray(t.domains)
            ? t.domains.map((d: { domain?: string }) => d?.domain || "").filter(Boolean)
            : [],
          status: t.status,
          dbType: t.dbConnectionString ? "dedicated_db" : "shared_db",
          isBuiltin: false,
          alamat: t.alamat || null,
          kota: t.kota || null,
          kecamatanUtama: t.kecamatanUtama || null,
          paketLangganan: t.paketLangganan || null,
        })
      ),
    ].filter((item): item is TenantListItem => item !== null);

    return NextResponse.json(
      {
        success: true,
        total: combined.length,
        tenants: combined,
      },
      { headers: corsHeaders }
    );
  } catch (error: any) {
    console.error("[Core API] Error mengambil daftar tenant:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar tenant." },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * POST: Tambah mitra tenant baru beserta database & domain mapping (Superadmin only)
 */
export async function POST(request: Request) {
  const corsHeaders = buildCorsHeaders(request);

  try {
    const session = await getSession();
    if (!session || session.role !== "superadmin") {
      return NextResponse.json(
        { error: "Akses ditolak: Hanya Superadmin yang berwenang menambah atau memprovisioning tenant." },
        { status: 403, headers: corsHeaders }
      );
    }

    const body = await request.json();
    const {
      slug,
      namaMitra,
      penanggungJawab,
      noTelepon,
      email,
      alamat,
      kota,
      kecamatanUtama,
      tipePengelola,
      paketLangganan,
      dbConnectionString,
      customDomain,
    } = body;

    if (!slug || !namaMitra) {
      return NextResponse.json(
        { error: "Slug dan nama mitra wajib diisi." },
        { status: 400, headers: corsHeaders }
      );
    }

    const cleanSlug = String(slug).toLowerCase().trim().replace(/[^a-z0-9-]/g, "-");
    const domainSetupFee = body.domainSetupFee !== undefined ? Number(body.domainSetupFee) : 0;
    const setupFeePaid = body.setupFeePaid !== undefined ? body.setupFeePaid === true : true;
    const platformFeeNominal = body.platformFeeNominal !== undefined ? Number(body.platformFeeNominal) : 0;
    const platformFeeRate = body.platformFeeRate !== undefined ? Number(body.platformFeeRate) : DEFAULT_COMMISSION_WASTEPAY;
    const commissionRateWastepay = body.commissionRateWastepay !== undefined ? Number(body.commissionRateWastepay) : DEFAULT_COMMISSION_WASTEPAY;
    const commissionRateMitra = body.commissionRateMitra !== undefined ? Number(body.commissionRateMitra) : DEFAULT_COMMISSION_MITRA;
    const canonicalKec = kecamatanUtama ? (normalizeDepokKecamatan(String(kecamatanUtama)) || String(kecamatanUtama).trim()) : null;

    // Buat tenant baru di database
    const newTenant = await prisma.tenant.create({
      data: {
        slug: cleanSlug,
        namaMitra: String(namaMitra).trim(),
        penanggungJawab: penanggungJawab ? String(penanggungJawab).trim() : null,
        noTelepon: noTelepon ? String(noTelepon).trim() : null,
        email: email ? String(email).trim().toLowerCase() : null,
        alamat: alamat ? String(alamat).trim() : null,
        kota: kota ? String(kota).trim() : "Kota Depok",
        kecamatanUtama: canonicalKec,
        tipePengelola: tipePengelola || "tps3r",
        paketLangganan: paketLangganan || "kemitraan_depok",
        dbConnectionString: dbConnectionString ? String(dbConnectionString).trim() : null,
        customDomain: customDomain ? String(customDomain).toLowerCase().trim() : null,
        subdomain: `${cleanSlug}.o2whero.com`,
        status: "aktif",
        domains: customDomain
          ? {
              create: [
                { domain: String(customDomain).toLowerCase().trim(), isPrimary: true },
                { domain: `${cleanSlug}.o2whero.com`, isPrimary: false },
              ],
            }
          : {
              create: [{ domain: `${cleanSlug}.o2whero.com`, isPrimary: true }],
            },
      },
      include: {
        domains: true,
      },
    });

    // Daftarkan langsung ke in-memory cache agar resolusi domain aktif instan tanpa restart
    registerDynamicTenant(dbTenantToConfig(newTenant));

    // Otomatisasi Akun Admin Pertama Mitra (Onboarding Wizard)
    let initialAdminUser: any = null;
    const initialPassword = body.adminPassword || "Mitra123!";
    if (email && String(email).trim()) {
      const cleanEmail = String(email).trim().toLowerCase();
      const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
      if (!existingUser) {
        const hashedPassword = await hashPassword(initialPassword);
        initialAdminUser = await prisma.user.create({
          data: {
            email: cleanEmail,
            password: hashedPassword,
            nama: penanggungJawab ? String(penanggungJawab).trim() : `Admin ${namaMitra}`,
            role: "admin",
            noTelepon: noTelepon ? String(noTelepon).trim() : null,
            tenantId: newTenant.id,
          },
          select: {
            id: true,
            email: true,
            nama: true,
            role: true,
          },
        });
      }
    }

    // Alokasikan slot kecamatan Depok secara atomik (min 1, maks 5 mitra/kecamatan)
    if (canonicalKec) {
      try {
        await prisma.$transaction((tx) =>
          allocateMitraSlotInTx(tx, {
            tenantId: newTenant.id,
            kecamatan: canonicalKec,
          })
        );
      } catch (slotErr) {
        console.warn("[Core API] Gagal alokasi slot kecamatan:", slotErr);
      }
    }

    // Inisialisasi Paket Kemitraan Rp 0/bln
    try {
      await prisma.tenantSubscription.create({
        data: {
          tenantId: newTenant.id,
          planName: paketLangganan || "kemitraan_depok",
          status: "aktif",
          domainSetupFee,
          setupFeePaid,
          pricePerMonth: 0,
        },
      });
    } catch (subErr) {
      console.warn("[Core API] Gagal inisialisasi subscription tenant:", subErr);
    }

    // Inisialisasi Konfigurasi Komisi WastePay (10% WastePay / 5% Mitra, Rp 0/bln)
    try {
      await prisma.tenantPaymentConfig.create({
        data: {
          tenantId: newTenant.id,
          platformFeeNominal,
          platformFeeRate,
          commissionRateWastepay,
          commissionRateMitra,
          gatewayMode: "centralized_pool",
          feeBearerPolicy: "hybrid",
        },
      });
    } catch (payCfgErr) {
      console.warn("[Core API] Gagal inisialisasi payment config tenant:", payCfgErr);
    }

    // Inisialisasi Buku Kas & Saldo Awal di TenantLedger
    try {
      await prisma.tenantLedger.create({
        data: {
          tenantId: newTenant.id,
          tipe: "ADJUSTMENT",
          nominalGross: 0,
          feeGateway: 0,
          feePlatform: 0,
          nominalNet: 0,
          saldoSetelah: 0,
          keterangan: `Inisialisasi Buku Kas Mitra Baru Paket ${(paketLangganan || "Starter").toUpperCase()} - ${newTenant.namaMitra}`,
        },
      });

      if (domainSetupFee > 0) {
        await prisma.tenantLedger.create({
          data: {
            tenantId: newTenant.id,
            tipe: "SAAS_INVOICE",
            nominalGross: domainSetupFee,
            feeGateway: 0,
            feePlatform: domainSetupFee,
            nominalNet: 0,
            saldoSetelah: 0,
            keterangan: `Biaya Setup Domain Flat Awal (Rp ${domainSetupFee.toLocaleString("id-ID")}) - Status: ${setupFeePaid ? "LUNAS" : "TERTAGIH"}`,
          },
        });
      }
    } catch (ledgerErr) {
      console.warn("[Core API] Gagal mencatat ledger awal tenant:", ledgerErr);
    }

    // Audit Log Aktivitas Superadmin
    try {
      await prisma.auditLog.create({
        data: {
          aksi: "create",
          entitas: "Tenant",
          entitasId: initialAdminUser?.id || 0,
          dataBaru: JSON.stringify({
            tenantId: newTenant.id,
            slug: newTenant.slug,
            namaMitra: newTenant.namaMitra,
            adminEmail: initialAdminUser?.email || null,
          }),
          userId: session.id,
        },
      });
    } catch {
      // Abaikan jika audit log gagal
    }

    return NextResponse.json(
      {
        success: true,
        message: `Mitra ${newTenant.namaMitra} berhasil didaftarkan dan diaktifkan!`,
        tenant: newTenant,
        initialAdmin: initialAdminUser
          ? {
              email: initialAdminUser.email,
              tempPassword: initialPassword,
            }
          : null,
      },
      { status: 201, headers: corsHeaders }
    );
  } catch (error: unknown) {
    console.error("[Core API] Error membuat tenant baru:", error);
    return NextResponse.json(
      { error: "Gagal mendaftarkan tenant baru." },
      { status: 500, headers: corsHeaders }
    );
  }
}
