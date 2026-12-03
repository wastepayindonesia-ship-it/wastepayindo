import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { validateWaNumber } from "@/lib/wa";
import { resolveTenantByHost, buildTenantFilter } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const tenantCtx = resolveTenantByHost(rawHost);
  const tenantScope = !tenantCtx.isCore
    ? buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot)
    : {};

  try {
    const body = await request.json().catch(() => ({}));
    const singleId = body.id ? parseInt(String(body.id), 10) : null;
    const idsList = Array.isArray(body.ids) ? body.ids.map((x: any) => parseInt(String(x), 10)).filter((n: number) => !isNaN(n)) : null;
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

    // ── KASUS 1: CEK TUNGGAL (SINGLE ID) ──
    if (singleId && !isNaN(singleId)) {
      const pelanggan = await prisma.pelanggan.findFirst({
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
      });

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
        });
      }

      let newKondisi = pelanggan.kondisiAkun;
      let newAlasan = pelanggan.alasanKendala;

      if (val.active) {
        // Jika sebelumnya alasan kendalanya hanya nomor mati, kembalikan ke sehat
        if (newAlasan === "wa_tidak_aktif" || newAlasan === "no_hp_mati") {
          newAlasan = null;
          newKondisi = "sehat";
        }
      } else {
        newKondisi = "bermasalah";
        newAlasan = "wa_tidak_aktif";
      }

      const updated = await prisma.pelanggan.update({
        where: { id: pelanggan.id },
        data: {
          kondisiAkun: newKondisi,
          alasanKendala: newAlasan,
          catatan: updateCatatanWa(pelanggan.catatan, val.active ? "Aktif" : "Tidak Terdaftar", tglSekarang),
          terakhirFollowUp: new Date(),
        },
      });

      logAudit("update", "Pelanggan", pelanggan.id, null, {
        aksi: "cek_wa_tunggal",
        noTelepon: pelanggan.noTelepon,
        waAktif: val.active,
        statusText: val.statusText,
        admin: session.nama || session.email,
      }).catch(() => {});

      return NextResponse.json({
        ok: true,
        result: {
          id: updated.id,
          nama: updated.nama,
          noTelepon: updated.noTelepon,
          kondisiAkun: updated.kondisiAkun,
          alasanKendala: updated.alasanKendala,
          waAktif: val.active,
          checked: val.checked,
          statusText: val.statusText,
        },
      });
    }

    // ── KASUS 2: CEK MASSAL SATU PERSATU (BATCH BERMASALAH / LIST) ──
    let targetList: Array<{ id: number; nama: string; noTelepon: string; kondisiAkun: string | null; alasanKendala: string | null; catatan: string | null }> = [];

    if (idsList && idsList.length > 0) {
      targetList = await prisma.pelanggan.findMany({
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
      targetList = await prisma.pelanggan.findMany({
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
      targetList = await prisma.pelanggan.findMany({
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
      targetList = await prisma.pelanggan.findMany({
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

      let newKondisi = p.kondisiAkun;
      let newAlasan = p.alasanKendala;

      if (val.active) {
        if (newAlasan === "wa_tidak_aktif" || newAlasan === "no_hp_mati") {
          newAlasan = null;
          newKondisi = "sehat";
        }
      } else {
        newKondisi = "bermasalah";
        newAlasan = "wa_tidak_aktif";
      }

      await prisma.pelanggan.update({
        where: { id: p.id },
        data: {
          kondisiAkun: newKondisi,
          alasanKendala: newAlasan,
          catatan: updateCatatanWa(p.catatan, val.active ? "Aktif" : "Tidak Terdaftar", tglSekarang),
          terakhirFollowUp: new Date(),
        },
      });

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

    logAudit("update", "Pelanggan", "batch_wa", null, {
      aksi: "cek_wa_massal",
      totalDiproses: results.length,
      waAktifCount: results.filter((r) => r.checked && r.waAktif).length,
      waMatiCount: results.filter((r) => r.checked && !r.waAktif).length,
      uncheckedCount: results.filter((r) => !r.checked).length,
      admin: session.nama || session.email,
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      count: results.length,
      aktifCount: results.filter((r) => r.checked && r.waAktif).length,
      matiCount: results.filter((r) => r.checked && !r.waAktif).length,
      uncheckedCount: results.filter((r) => !r.checked).length,
      results,
    });
  } catch (err: any) {
    console.error("Gagal cek WA pelanggan:", err);
    return NextResponse.json({
      error: "Gagal memproses pengecekan WhatsApp",
      detail: err?.message,
    }, { status: 500 });
  }
}
