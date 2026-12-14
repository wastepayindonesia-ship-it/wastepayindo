import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateTunggakan, hitungJatuhTempoKonsumen } from "@/lib/tagihan";
import { generateNoInvoice } from "@/lib/invoice";
import {
  buildTagihanWa,
  isWaEnabled,
  kirimWhatsApp,
  templateReminder,
  templateTagihanBaru,
} from "@/lib/wa";
import { decryptCredential } from "@/lib/credential-vault";

export const dynamic = "force-dynamic";

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length !== secret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(secret));
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * GET /api/cron/billing
 * Automasi harian multi-tenant (dilindungi CRON_SECRET):
 * 1. Update status tunggakan jatuh tempo.
 * 2. Generate tagihan bulanan untuk pelanggan aktif yang belum terbit tagihannya bulan ini.
 * 3. Kirim reminder WA H-3 dan H-1 jatuh tempo secara idempoten per pelanggan per hari.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await updateTunggakan();

    const now = new Date();
    const bulan = now.getMonth() + 1;
    const tahun = now.getFullYear();
    const today = startOfToday();
    const h3Start = new Date(today.getTime() + 3 * 86_400_000);
    const h3End = new Date(h3Start.getTime() + 86_400_000);
    const h1Start = new Date(today.getTime() + 1 * 86_400_000);
    const h1End = new Date(h1Start.getTime() + 86_400_000);

    const activeTenants = await prisma.tenant.findMany({
      where: { status: "aktif", slug: { not: "core" } },
      include: { waConfig: true, domains: true },
    });

    const summary: Array<{
      tenantId: string;
      generated: number;
      reminded: number;
      skippedDuplicateWa: number;
    }> = [];

    for (const tenant of activeTenants) {
      const isPilot = tenant.slug === "upsheru" || tenant.paketLangganan === "percontohan";
      const tenantFilter = isPilot
        ? { OR: [{ tenantId: tenant.id }, { tenantId: null }] }
        : { tenantId: tenant.id };

      const pelangganList = await prisma.pelanggan.findMany({
        where: { ...tenantFilter, status: "aktif", deletedAt: null },
        include: { paket: true },
      });

      const existingIds = new Set(
        (
          await prisma.tagihan.findMany({
            where: {
              ...tenantFilter,
              bulan,
              tahun,
              pelangganId: { in: pelangganList.map((p) => p.id) },
            },
            select: { pelangganId: true },
          })
        ).map((t) => t.pelangganId)
      );

      const tarifMap = new Map(
        (await prisma.kategoriTarif.findMany({ where: tenantFilter })).map((k) => [
          k.kategori,
          k.tarif,
        ])
      );

      const waApiKey =
        decryptCredential(tenant.waConfig?.waApiKey1) ||
        tenant.waConfig?.waApiKey1 ||
        process.env.WA_API_KEY?.trim() ||
        "";
      const canSendWa = Boolean(waApiKey) || isWaEnabled();
      const host = tenant.customDomain || tenant.subdomain;

      let generated = 0;
      let reminded = 0;
      let skippedDuplicateWa = 0;

      // 1. Terbitkan tagihan bulan berjalan bila siklus pelanggan sudah tiba / belum ada
      for (const p of pelangganList) {
        if (existingIds.has(p.id)) continue;
        const jumlah =
          p.customTarif ?? p.paket?.harga ?? tarifMap.get(p.kategori) ?? 0;
        if (jumlah <= 0) continue;

        const jatuhTempo = hitungJatuhTempoKonsumen(p.createdAt, bulan, tahun);
        const noInvoice = generateNoInvoice(p.kodePelanggan, bulan, tahun);
        await prisma.tagihan.create({
          data: {
            pelangganId: p.id,
            bulan,
            tahun,
            jumlah,
            status: "belum_bayar",
            jatuhTempo,
            keterangan: `Tagihan otomatis bulan ${bulan}/${tahun}`,
            noInvoice,
            tenantId: tenant.id,
          },
        });
        generated++;

        if (canSendWa && p.noTelepon && p.skemaBayar !== "kolektif_anggota" && waApiKey) {
          const tagWa = buildTagihanWa(
            {
              noInvoice,
              bulan,
              tahun,
              jumlah,
              denda: 0,
              jatuhTempo,
              kodePelanggan: p.kodePelanggan,
              paket: p.paket?.nama,
            },
            p.nama
          );
          if (host) {
            tagWa.link = `https://${host}/bayar-tagihan?invoice=${encodeURIComponent(tagWa.noInvoice)}`;
          }
          const tpl = await templateTagihanBaru(tagWa);
          const sent = await kirimWhatsApp(p.noTelepon, tpl.pesan, { apiKey: waApiKey });
          await prisma.notifikasi.create({
            data: {
              tipe: "tagihan_baru",
              judul: tpl.judul,
              pesan: tpl.pesan,
              penerima: p.noTelepon,
              pelangganId: p.id,
              tenantId: tenant.id,
              status: sent.ok ? "terkirim" : "gagal",
              dikirimPada: sent.ok ? new Date() : null,
              error: sent.ok ? null : sent.error || null,
            },
          });
        }
      }

      // 2. Reminder H-3 & H-1 jatuh tempo yang idempoten (maks 1x per pelanggan per hari)
      const dueSoon = await prisma.tagihan.findMany({
        where: {
          ...tenantFilter,
          status: "belum_bayar",
          deletedAt: null,
          OR: [
            { jatuhTempo: { gte: h3Start, lt: h3End } },
            { jatuhTempo: { gte: h1Start, lt: h1End } },
          ],
          pelanggan: {
            deletedAt: null,
            skemaBayar: { not: "kolektif_anggota" },
          },
        },
        include: { pelanggan: { include: { paket: true } } },
      });

      if (dueSoon.length > 0 && waApiKey) {
        const sentTodaySet = new Set(
          (
            await prisma.notifikasi.findMany({
              where: {
                tenantId: tenant.id,
                tipe: "tagihan_jatuh_tempo",
                createdAt: { gte: today },
                status: { in: ["terkirim", "pending"] },
                pelangganId: { in: dueSoon.map((d) => d.pelangganId) },
              },
              select: { pelangganId: true },
            })
          ).map((n) => n.pelangganId)
        );

        for (const t of dueSoon) {
          if (sentTodaySet.has(t.pelangganId) || !t.pelanggan.noTelepon) {
            skippedDuplicateWa++;
            continue;
          }
          const tagWa = buildTagihanWa(
            {
              noInvoice: t.noInvoice,
              bulan: t.bulan,
              tahun: t.tahun,
              jumlah: t.jumlah,
              denda: t.denda,
              jatuhTempo: t.jatuhTempo,
              kodePelanggan: t.pelanggan.kodePelanggan,
              paket: t.pelanggan.paket?.nama,
            },
            t.pelanggan.nama
          );
          if (host) {
            tagWa.link = `https://${host}/bayar-tagihan?invoice=${encodeURIComponent(tagWa.noInvoice)}`;
          }
          const sisaHari = Math.max(
            0,
            Math.round((new Date(t.jatuhTempo).getTime() - today.getTime()) / 86_400_000)
          );
          const tpl = await templateReminder(tagWa, sisaHari);
          const sent = await kirimWhatsApp(t.pelanggan.noTelepon, tpl.pesan, { apiKey: waApiKey });
          await prisma.notifikasi.create({
            data: {
              tipe: "tagihan_jatuh_tempo",
              judul: tpl.judul,
              pesan: tpl.pesan,
              penerima: t.pelanggan.noTelepon,
              pelangganId: t.pelangganId,
              tenantId: tenant.id,
              status: sent.ok ? "terkirim" : "gagal",
              dikirimPada: sent.ok ? new Date() : null,
              error: sent.ok ? null : sent.error || null,
            },
          });
          sentTodaySet.add(t.pelangganId);
          if (sent.ok) reminded++;
        }
      }

      summary.push({
        tenantId: tenant.id,
        generated,
        reminded,
        skippedDuplicateWa,
      });
    }

    return NextResponse.json({ ok: true, tenantsProcessed: summary.length, summary });
  } catch (err) {
    console.error("[Cron Billing] Error:", err);
    return NextResponse.json({ error: "Cron billing failed" }, { status: 500 });
  }
}
