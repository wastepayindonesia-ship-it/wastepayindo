import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { withTenantRequestContext } from "@/lib/tenant/authorized-request";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  assertStrictTenantOwnership,
  handleTenantError,
  TenantIsolationError,
} from "@/lib/tenant";
import { ROLE_HIERARCHY, type Role } from "@/lib/rbac";
import { KODE_REGEX, normalizeHouseStatus } from "@/lib/perumahan";

type Params = { params: Promise<{ id: string }> };

/**
 * Data penghuni yang boleh dikembalikan per tingkat akses.
 *
 * Petugas lapangan (level 10) hanya butuh tahu ADA penghuni dan namanya untuk
 * mengenali unit di lapangan. Nomor WA pelanggan adalah PII yang tidak diperlukan
 * untuk tugas angkut — lihat WASTEPAY_PERUMAHAN_CLI_PROMPT.md §5 (petugas/driver
 * dilarang melihat nama/WA pelanggan yang tidak diperlukan). Kasir (20) dan
 * admin (50) tetap menerima nomor untuk keperluan penagihan.
 */
const KASIR_LEVEL = ROLE_HIERARCHY.kasir;

function occupancySelect(canSeePhone: boolean) {
  return {
    id: true,
    mulai: true,
    pelanggan: {
      select: canSeePhone
        ? { id: true, nama: true, noTelepon: true }
        : { id: true, nama: true },
    },
  } as const;
}

async function requireEstate(tx: Prisma.TransactionClient, idParam: string, tenantId: string, estateScope: string, estateId: number | null) {
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TenantIsolationError(400, "ID perumahan tidak valid");
  }
  if (estateScope === "deny" || (estateScope === "single_estate" && (!estateId || id !== estateId))) {
    throw new TenantIsolationError(404, "Perumahan tidak ditemukan.");
  }
  const estate = await tx.estate.findUnique({ where: { id }, select: { id: true, tenantId: true } });
  if (!estate) {
    throw new TenantIsolationError(404, "Perumahan tidak ditemukan.");
  }
  assertStrictTenantOwnership(estate, tenantId, "Perumahan");
  return estate;
}

export async function GET(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memiliki unit mitra." }, { status: 403 });
  }

  try {
    const id = (await params).id;
    const result = await withTenantRequestContext(request, context, async (tx) => {
    const estate = await requireEstate(tx, id, context.tenantId, context.estateScope, context.estateId);
    const url = new URL(request.url);
    const areaIdParam = url.searchParams.get("areaId");
    const status = url.searchParams.get("status");

    // areaId non-numerik → 400, bukan 500 dari Prisma.
    let areaId: number | undefined;
    if (areaIdParam) {
      const parsed = Number.parseInt(areaIdParam, 10);
      if (!Number.isInteger(parsed)) {
        return NextResponse.json({ error: "Parameter areaId tidak valid" }, { status: 400 });
      }
      areaId = parsed;
    }

    const effectiveRole = context.role as Role;
    const canSeePhone = (ROLE_HIERARCHY[effectiveRole] ?? 0) >= KASIR_LEVEL;

    const units = await tx.house.findMany({
      where: {
        tenantId: context.tenantId,
        estateId: estate.id,
        ...(areaId !== undefined ? { areaId } : {}),
        ...(status ? { status } : {}),
      },
      omit: { qrToken: true },
      include: {
        area: { select: { id: true, nama: true, tipe: true } },
        occupancies: {
          // Historical rows can violate estate relationships until reconciliation.
          // Do not return occupant PII unless both links resolve to this tenant/estate.
          where: {
            status: "aktif", tenantId: context.tenantId, estateId: estate.id,
            pelanggan: { is: { tenantId: context.tenantId, house: { is: { tenantId: context.tenantId, estateId: estate.id } } } },
          },
          select: occupancySelect(canSeePhone),
        },
      },
      orderBy: [{ kode: "asc" }],
    });

    return NextResponse.json(units);
    });
    if (!result.ok) return result.response;
    return result.data;
  } catch (err) {
    return handleTenantError(err);
  }
}

export async function POST(request: Request, { params }: Params) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak membuat unit mitra." }, { status: 403 });
  }

  try {
    const id = (await params).id;
    const body = await request.json();
    const kode = typeof body.kode === "string" ? body.kode.trim().toUpperCase() : "";
    if (!kode) {
      return NextResponse.json({ error: "Kode rumah wajib diisi" }, { status: 400 });
    }
    if (!KODE_REGEX.test(kode)) {
      return NextResponse.json(
        { error: "Kode rumah hanya boleh huruf, angka, '-' atau '_' (2-32 karakter)" },
        { status: 400 }
      );
    }

    // areaId non-numerik → 400 (bukan NaN yang berujung 500 dari Prisma).
    let areaId: number | null = null;
    if (body.areaId !== undefined && body.areaId !== null && body.areaId !== "") {
      const parsedArea = Number.parseInt(String(body.areaId), 10);
      if (!Number.isInteger(parsedArea)) {
        return NextResponse.json({ error: "areaId tidak valid" }, { status: 400 });
      }
      areaId = parsedArea;
    }
    let status: string = "aktif";
    if (body.status !== undefined && body.status !== null && body.status !== "") {
      const normalized = normalizeHouseStatus(body.status);
      if (normalized === null) {
        return NextResponse.json(
          { error: "Status rumah tidak valid (aktif | kosong | nonaktif)" },
          { status: 400 }
        );
      }
      status = normalized;
    }

    const result = await withTenantRequestContext(request, context, async (tx) => {
    const estate = await requireEstate(tx, id, context.tenantId, context.estateScope, context.estateId);
    if (areaId) {
      const area = await tx.estateArea.findFirst({
        where: { id: areaId, estateId: estate.id, tenantId: context.tenantId },
        select: { id: true },
      });
      if (!area) {
        return NextResponse.json({ error: "Area tidak ditemukan pada perumahan ini" }, { status: 404 });
      }
    }

    const house = await tx.house.create({
      omit: { qrToken: true },
      data: {
        tenantId: context.tenantId,
        estateId: estate.id,
        areaId: areaId || null,
        kode,
        alamat: typeof body.alamat === "string" && body.alamat.trim() ? body.alamat.trim() : null,
        latitude: typeof body.latitude === "number" ? body.latitude : null,
        longitude: typeof body.longitude === "number" ? body.longitude : null,
        status,
      },
    });

    await logAudit("create", "House", house.id, null, { kode, estateId: estate.id }, { tx, tenantId: context.tenantId });
    return NextResponse.json(house, { status: 201 });
    });
    if (!result.ok) return result.response;
    return result.data;
  } catch (err: unknown) {
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
      return NextResponse.json({ error: "Kode rumah sudah dipakai pada tenant ini" }, { status: 409 });
    }
    return handleTenantError(err);
  }
}
