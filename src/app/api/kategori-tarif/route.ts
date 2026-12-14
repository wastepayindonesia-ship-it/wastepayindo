import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  requireTenantContext,
  buildTenantFilter,
  handleTenantError,
} from "@/lib/tenant";

/**
 * Master tarif per kategori (level_1 … level_10).
 *
 * SEC-19: sebelumnya handler ini tidak memakai guard sesi/tenant sama sekali —
 * `GET` mengembalikan tarif seluruh tenant dan `POST` menulis baris tanpa
 * `tenantId`. Sekarang:
 *  - baca di-scope ke tenant aktif; baris `tenantId = NULL` (tarif default
 *    platform / data legacy pilot) tetap terbaca sebagai referensi global,
 *  - tulis selalu menempelkan `tenantId` dari konteks server, bukan body.
 */
export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  const tenantScope = buildTenantFilter(context.tenantId, context.isPilot);

  const kategoriTarif = await prisma.kategoriTarif.findMany({
    where: tenantScope,
  });

  // Natural numeric sort: Level 1, Level 2, ... Level 10
  kategoriTarif.sort((a, b) => {
    const numA = parseInt(a.kategori.replace(/\D/g, "") || "0", 10);
    const numB = parseInt(b.kategori.replace(/\D/g, "") || "0", 10);
    if (numA !== 0 && numB !== 0 && numA !== numB) {
      return numA - numB;
    }
    return a.kategori.localeCompare(b.kategori, undefined, { numeric: true });
  });

  return NextResponse.json(kategoriTarif);
}

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  try {
    const body = await request.json();
    const { kategori, label, tarif, deskripsi } = body;

    if (!kategori || !label || tarif === undefined) {
      return NextResponse.json({ error: "Data tidak lengkap" }, { status: 400 });
    }

    const nominal = parseFloat(tarif);
    if (!Number.isFinite(nominal) || nominal < 0) {
      return NextResponse.json({ error: "Tarif harus angka tidak negatif" }, { status: 400 });
    }

    const created = await prisma.kategoriTarif.create({
      data: {
        tenantId: context.tenantId,
        kategori: String(kategori).trim(),
        label: String(label).trim(),
        tarif: nominal,
        deskripsi: deskripsi ?? null,
      },
    });

    await logAudit("create", "KategoriTarif", created.id, undefined, {
      kategori: created.kategori,
      tarif: created.tarif,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json(
        {
          error:
            "Kode kategori tersebut sudah dipakai. Kategori tarif bersifat unik per platform — gunakan kode lain untuk tarif khusus tenant Anda.",
        },
        { status: 409 }
      );
    }
    console.error("POST /api/kategori-tarif error:", err);
    return NextResponse.json({ error: "Gagal menambah kategori" }, { status: 500 });
  }
}
