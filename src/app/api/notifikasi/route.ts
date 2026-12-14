import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireTenantContext, buildTenantFilter } from "@/lib/tenant";
import { getBrandConfig } from "@/lib/brand";
import {
  isWaEnabled,
  kirimBlastWa,
  type TargetWa,
} from "@/lib/wa";

/**
 * POST /api/notifikasi
 * Kirim notifikasi WhatsApp ke pelanggan (spesifik atau semua).
 * Body: { tipe, judul, pesan, pelangganId? }
 *
 * Jika WA_API_KEY dikonfigurasi → kirim otomatis (status terkirim/gagal, delay anti-spam).
 * Jika tidak → simpan pending + kembalikan link wa.me untuk kirim manual.
 */
export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "kasir");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  const user = context.user;
  const tenantFilter = buildTenantFilter(context.tenantId, context.isPilot);
  const brandSignature = context.tenant.branding?.namaMitra || getBrandConfig().name;

  try {
    const body = await request.json();
    const { tipe, judul, pesan, pelangganId } = body;

    if (!judul || !pesan) {
      return NextResponse.json({ error: "Judul dan pesan harus diisi" }, { status: 400 });
    }

    let targets: TargetWa[] = [];

    if (pelangganId) {
      const p = await prisma.pelanggan.findFirst({
        where: { id: parseInt(pelangganId), ...tenantFilter },
        select: { id: true, nama: true, noTelepon: true },
      });
      if (!p) {
        return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
      }
      targets = [{ pelangganId: p.id, nama: p.nama, noTelepon: p.noTelepon }];
    } else {
      targets = (await prisma.pelanggan.findMany({
        where: { ...tenantFilter, status: "aktif", deletedAt: null },
        select: { id: true, nama: true, noTelepon: true },
      })).map((p) => ({ pelangganId: p.id, nama: p.nama, noTelepon: p.noTelepon }));
    }

    const autoSend = isWaEnabled();
    const hasil = await kirimBlastWa(
      targets,
      tipe || "pengumuman",
      async () => ({ judul, pesan: `*${judul}*\n\n${pesan}\n\n— ${brandSignature}` }),
      { createdById: user.id, tenantId: context.tenantId }
    );

    return NextResponse.json({
      message: autoSend
        ? `${hasil.terkirim} terkirim, ${hasil.gagal} gagal`
        : `${hasil.pending} notifikasi siap dikirim manual`,
      sent: hasil.terkirim + hasil.pending,
      terkirim: hasil.terkirim,
      failed: hasil.gagal,
      autoSend,
      failures: hasil.failures.length > 0 ? hasil.failures : undefined,
      // Link wa.me untuk kirim manual (fallback & ketika auto-send gagal)
      links: hasil.links.length > 0 ? hasil.links.map((l: any) => (typeof l === "string" ? l : l.link)) : undefined,
    });
  } catch {
    return NextResponse.json({ error: "Gagal mengirim notifikasi" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const ctxResult = await requireTenantContext(request, "kasir");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  const tenantFilter = buildTenantFilter(context.tenantId, context.isPilot);

  const { searchParams } = new URL(request.url);
  const statusParam = searchParams.get("status");
  const limitParam = parseInt(searchParams.get("limit") || "50", 10);
  const limit = Math.min(Math.max(limitParam, 1), 100);

  const where: any = { ...tenantFilter };
  if (statusParam && statusParam !== "semua") {
    where.status = statusParam;
  }

  const notifikasi = await prisma.notifikasi.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      pelanggan: { select: { id: true, nama: true } },
      createdBy: { select: { id: true, nama: true } },
    },
  });

  return NextResponse.json(notifikasi);
}
