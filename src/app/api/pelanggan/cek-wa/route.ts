import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { validateWaNumber } from "@/lib/wa";
import { requireTenantContext } from "@/lib/tenant";
import { withTenantRequestContext } from "@/lib/tenant/authorized-request";

export const dynamic = "force-dynamic";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "kasir");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;
  if (context.isCore) {
    return NextResponse.json(
      { error: "Portal pusat tidak memiliki daftar pelanggan operasional." },
      { status: 403 }
    );
  }
  if (context.estateScope === "deny" || (context.estateScope === "single_estate" && !context.estateId)) {
    return NextResponse.json({ error: "Akses pelanggan ditolak" }, { status: 403 });
  }
  const session = context.user;
  const tenantScope = {
    tenantId: context.tenantId,
    ...(context.estateScope === "single_estate" ? { house: { is: { tenantId: context.tenantId, estateId: context.estateId! } } } : {}),
  };

  try {
    const body = await request.json().catch(() => ({}));
    const singleId = body.id != null ? Number(body.id) : null;
    const idsList: number[] | null = Array.isArray(body.ids) ? body.ids.map(Number) : null;
    if ((singleId !== null && (!Number.isSafeInteger(singleId) || singleId <= 0)) ||
        (idsList && (idsList.length === 0 || idsList.some((id) => !Number.isSafeInteger(id) || id <= 0)))) {
      return NextResponse.json({ error: "ID pelanggan tidak valid" }, { status: 400 });
    }
    const mode = body.mode || (singleId ? "single" : idsList ? "list" : "bermasalah");

    const tglSekarang = new Date().toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    // Helper untuk membersihkan tag [WA: ...] lama dari catatan
    const updateCatatanWa = (catatanLama: string | null, statusWa: "Aktif" | "Tidak Terdaftar", tgl: string) => {
      const clean = (catatanLama || "")
        .replace(/\[WA:[^\]]+\]/g, "")
        .trim();
      const tag = `[WA: ${statusWa} (${tgl})]`;
      return clean ? `${clean} | ${tag}` : tag;
    };

    type Target = { id: number; nama: string; noTelepon: string; kondisiAkun: string | null; alasanKendala: string | null; catatan: string | null };
    const saveResult = async (p: Target, active: boolean, statusText: string) => {
      const scoped = await withTenantRequestContext(request, context, async (tx) => {
        const newAlasan = active ? (["wa_tidak_aktif", "no_hp_mati"].includes(p.alasanKendala || "") ? null : p.alasanKendala) : "wa_tidak_aktif";
        const newKondisi = active ? (newAlasan === null && p.alasanKendala !== null ? "sehat" : p.kondisiAkun) : "bermasalah";
        const updated = await tx.pelanggan.updateMany({
          where: { id: p.id, deletedAt: null, ...tenantScope, noTelepon: p.noTelepon, kondisiAkun: p.kondisiAkun, alasanKendala: p.alasanKendala, catatan: p.catatan },
          data: { kondisiAkun: newKondisi, alasanKendala: newAlasan, catatan: updateCatatanWa(p.catatan, active ? "Aktif" : "Tidak Terdaftar", tglSekarang), terakhirFollowUp: new Date() },
        });
        if (updated.count !== 1) return null;
        await logAudit("update", "Pelanggan", p.id, null, { aksi: "cek_wa", waAktif: active, statusText, adminId: session.id }, { tx, tenantId: context.tenantId, actorId: session.id });
        return { kondisiAkun: newKondisi, alasanKendala: newAlasan };
      });
      if (!scoped.ok) throw new Error("Konteks tenant tidak tersedia");
      return scoped.data;
    };

    // ── KASUS 1: CEK TUNGGAL (SINGLE ID) ──
    if (singleId && !isNaN(singleId)) {
      const read = await withTenantRequestContext(request, context, (tx) => tx.pelanggan.findFirst({
        where: {
          id: singleId,
          deletedAt: null,
          ...tenantScope,
        },
        select: {
          id: true,
          nama: true,
          noTelepon: true,
          kondisiAkun: true,
          alasanKendala: true,
          catatan: true,
        },
      }));
      if (!read.ok) return read.response;
      const pelanggan = read.data;

      if (!pelanggan) {
        return NextResponse.json({ error: "Pelanggan tidak ditemukan" }, { status: 404 });
      }

      if (!pelanggan.noTelepon || pelanggan.noTelepon.trim().length < 9) {
        return NextResponse.json({
          error: "Nomor telepon pelanggan kosong atau tidak valid.",
        }, { status: 400 });
      }

      const val = await validateWaNumber(pelanggan.noTelepon);

      if (!val.checked) {
        return NextResponse.json({
          ok: true,
          result: {
            id: pelanggan.id,
            nama: pelanggan.nama,
            noTelepon: pelanggan.noTelepon,
            kondisiAkun: pelanggan.kondisiAkun,
            alasanKendala: pelanggan.alasanKendala,
            waAktif: false,
            checked: false,
            statusText: val.statusText,
          },
        }, { headers: { "Cache-Control": "private, no-store" } });
      }

      const updated = await saveResult(pelanggan, val.active, val.statusText);
      if (!updated) return NextResponse.json({ error: "Data pelanggan berubah; ulangi pengecekan" }, { status: 409 });

      return NextResponse.json({
        ok: true,
        result: {
          id: pelanggan.id,
          nama: pelanggan.nama,
          noTelepon: pelanggan.noTelepon,
          kondisiAkun: updated.kondisiAkun,
          alasanKendala: updated.alasanKendala,
          waAktif: val.active,
          checked: val.checked,
          statusText: val.statusText,
        },
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    // ── KASUS 2: CEK MASSAL SATU PERSATU (BATCH BERMASALAH / LIST) ──
    const readBatch = await withTenantRequestContext(request, context, async (tx) => {
    let targetList: Target[] = [];
    if (idsList && idsList.length > 0) {
      targetList = await tx.pelanggan.findMany({
        where: {
          id: { in: idsList },
          deletedAt: null,
          ...tenantScope,
        },
        select: {
          id: true,
          nama: true,
          noTelepon: true,
          kondisiAkun: true,
          alasanKendala: true,
          catatan: true,
        },
        take: 50,
      });
    } else if (mode === "aktif_belum_dicek") {
      targetList = await tx.pelanggan.findMany({
        where: {
          status: "aktif",
          deletedAt: null,
          ...tenantScope,
          OR: [
            { catatan: null },
            { NOT: { catatan: { contains: "[WA:" } } },
          ],
        },
        select: {
          id: true,
          nama: true,
          noTelepon: true,
          kondisiAkun: true,
          alasanKendala: true,
          catatan: true,
        },
        orderBy: { id: "asc" },
        take: 30,
      });
    } else if (mode === "aktif" || mode === "all") {
      targetList = await tx.pelanggan.findMany({
        where: {
          status: "aktif",
          deletedAt: null,
          ...tenantScope,
        },
        select: {
          id: true,
          nama: true,
          noTelepon: true,
          kondisiAkun: true,
          alasanKendala: true,
          catatan: true,
        },
        orderBy: { id: "asc" },
        take: 30,
      });
    } else {
      // Default mode="bermasalah": ambil pelanggan bermasalah atau belum dicek
      targetList = await tx.pelanggan.findMany({
        where: {
          status: "aktif",
          deletedAt: null,
          ...tenantScope,
          OR: [
            { kondisiAkun: "bermasalah" },
            { kondisiAkun: "butuh_survei" },
            { alasanKendala: { not: null } },
            { catatan: { contains: "mati" } },
            { catatan: { contains: "tidak aktif" } },
            { catatan: { contains: "centang 1" } },
          ],
        },
        select: {
          id: true,
          nama: true,
          noTelepon: true,
          kondisiAkun: true,
          alasanKendala: true,
          catatan: true,
        },
        take: 30, // Batch per 30 nomor agar tidak timeout
      });
    }

    return targetList;
    });
    if (!readBatch.ok) return readBatch.response;
    const targetList = readBatch.data;

    if (targetList.length === 0) {
      return NextResponse.json({
        ok: true,
        count: 0,
        message: "Tidak ada pelanggan bermasalah yang perlu dicek saat ini.",
        results: [],
      });
    }

    const results: Array<{
      id: number;
      nama: string;
      noTelepon: string;
      waAktif: boolean;
      checked: boolean;
      kondisiAkun: string | null;
      alasanKendala: string | null;
      statusText: string;
    }> = [];

    // Validasi satu-per-satu berurutan dengan jeda ramah rate-limit
    for (let i = 0; i < targetList.length; i++) {
      const p = targetList[i];
      if (!p.noTelepon || p.noTelepon.trim().length < 9) {
        results.push({
          id: p.id,
          nama: p.nama,
          noTelepon: p.noTelepon || "",
          waAktif: false,
          checked: true,
          kondisiAkun: "bermasalah",
          alasanKendala: "no_hp_kosong",
          statusText: "Nomor kosong / tidak lengkap",
        });
        continue;
      }

      if (i > 0) {
        await sleep(400); // Jeda 400ms antar panggilan API gateway Fonnte
      }

      const val = await validateWaNumber(p.noTelepon);
      if (!val.checked) {
        results.push({
          id: p.id,
          nama: p.nama,
          noTelepon: p.noTelepon,
          waAktif: false,
          checked: false,
          kondisiAkun: p.kondisiAkun,
          alasanKendala: p.alasanKendala,
          statusText: val.statusText,
        });
        continue;
      }

      const saved = await saveResult(p, val.active, val.statusText);
      if (!saved) {
        results.push({ id: p.id, nama: p.nama, noTelepon: p.noTelepon, waAktif: false, checked: false, kondisiAkun: p.kondisiAkun, alasanKendala: p.alasanKendala, statusText: "Data berubah; ulangi pengecekan" });
        continue;
      }
      const { kondisiAkun: newKondisi, alasanKendala: newAlasan } = saved;

      results.push({
        id: p.id,
        nama: p.nama,
        noTelepon: p.noTelepon,
        waAktif: val.active,
        checked: true,
        kondisiAkun: newKondisi,
        alasanKendala: newAlasan,
        statusText: val.statusText,
      });
    }

    return NextResponse.json({
      ok: true,
      count: results.length,
      aktifCount: results.filter((r) => r.checked && r.waAktif).length,
      matiCount: results.filter((r) => r.checked && !r.waAktif).length,
      uncheckedCount: results.filter((r) => !r.checked).length,
      results,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err: unknown) {
    console.error("Gagal cek WA pelanggan:", err);
    return NextResponse.json({ error: "Gagal memproses pengecekan WhatsApp" }, { status: 500 });
  }
}
