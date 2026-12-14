import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { persistBase64Image } from "@/lib/server/media-storage";
import { readJsonCache, writeJsonCacheAtomic } from "@/lib/server/ephemeral-json-cache";
import { kirimNotifUpdateKomplainPelanggan } from "@/lib/server/komplain-notif";
import { requireTenantContext, withTenantWhere } from "@/lib/tenant";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const UPDATE_FILE = path.join(process.cwd(), "data", "komplain_updates.json");
const MASTER_FILE = path.join(process.cwd(), "data", "komplain_master.json");

/**
 * Endpoint sinkronisasi status komplain untuk petugas lapangan.
 *
 * KEAMANAN (SEC-14):
 * Sebelumnya endpoint ini hanya dilindungi PIN statis hardcoded
 * (`["2026","7788","1234"]`), tanpa rate limit, tanpa filter tenant, dan
 * mengembalikan nama/noTelepon/alamat/foto rumah pelanggan dari SELURUH tenant
 * dengan `Access-Control-Allow-Origin: *`. Siapa pun yang menebak PIN bisa
 * membaca PII lintas tenant.
 *
 * Sekarang: wajib sesi login + tenant context, query selalu di-scope ke tenant
 * aktif, PIN statis dihapus, CORS dibatasi ke origin aplikasi sendiri, dan ada
 * rate limit per pengguna.
 */

const CORS_METHODS = "GET, POST, OPTIONS";
const CORS_HEADERS = "Content-Type, Authorization";

function getCorsHeaders(request: Request) {
  // Hanya echo origin yang sama dengan origin request; bukan wildcard.
  const origin = request.headers.get("origin");
  const selfOrigin = new URL(request.url).origin;
  const allowOrigin = origin && origin === selfOrigin ? origin : selfOrigin;
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": CORS_METHODS,
    "Access-Control-Allow-Headers": CORS_HEADERS,
    Vary: "Origin",
  };
}

function maskNomor(val: string | null | undefined): string {
  if (!val) return "-";
  const str = String(val).trim();
  const digits = str.replace(/\D/g, "");
  if (digits.length >= 10 && (digits.startsWith("08") || digits.startsWith("628"))) {
    const prefix = digits.startsWith("628") ? "08" + digits.slice(3, 5) : digits.slice(0, 4);
    const suffix = digits.slice(-4);
    return `${prefix}-xxxx-${suffix}`;
  }
  if (digits.length >= 8) {
    return `${digits.slice(0, 3)}-xxxx-${digits.slice(-3)}`;
  }
  if (str.length > 5) {
    return `${str.slice(0, 3)}xx${str.slice(-2)}`;
  }
  return str;
}

function maskTextPhone(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/(08\d{2}|\+?628\d{2})\d{4,6}(\d{4})/g, "$1-xxxx-$2");
}

/** Rate limit key: per pengguna per tenant, bukan per IP (IP mudah dipalsukan). */
function rateKey(context: { tenantId: string; user: { id: number } }, action: string): string {
  return `komplain-sync:${action}:${context.tenantId}:${context.user.id}`;
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const cors = getCorsHeaders(request);

  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  if (context.isCore) {
    return NextResponse.json(
      { success: false, error: "Endpoint ini hanya tersedia pada portal mitra operasional." },
      { status: 403, headers: cors }
    );
  }

  if (!(await allowAttempt(rateKey(context, "get"), { max: 120, windowMs: 15 * 60 * 1000 }))) {
    return NextResponse.json(
      {
        success: false,
        error: `Terlalu banyak permintaan. Coba lagi dalam ${retryAfterSeconds(rateKey(context, "get"))} detik.`,
      },
      { status: 429, headers: cors }
    );
  }

  try {
    let complaints: unknown[] = [];
    let dbSuccess = false;

    try {
      const dbKomplain = await prisma.komplain.findMany({
        where: withTenantWhere({}, { tenantId: context.tenantId, isPilot: context.isPilot }),
        include: {
          pelanggan: {
            select: {
              id: true,
              nama: true,
              noTelepon: true,
              kodePelanggan: true,
              alamat: true,
              rtRw: true,
              patokanLokasi: true,
              fotoRumah: true,
              latitude: true,
              longitude: true,
              kelurahan: { select: { nama: true } },
              wilayah: { select: { nama: true, zona: { select: { nama: true } } } },
              jadwal: {
                where: { aktif: true },
                take: 1,
                select: {
                  hari: true,
                  rute: { select: { nama: true } },
                },
              },
            },
          },
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 200,
      });

      if (dbKomplain && dbKomplain.length > 0) {
        dbSuccess = true;
        complaints = dbKomplain.map((k) => {
          const lat = k.pelanggan.latitude || -6.442;
          const lng = k.pelanggan.longitude || 106.835;
          const gmapsUrl =
            k.pelanggan.latitude && k.pelanggan.longitude
              ? `https://www.google.com/maps?q=${lat},${lng}`
              : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  (k.pelanggan.alamat || "") + " Depok"
                )}`;

          let jenisLabel = "Sampah Tidak Diangkut";
          if (k.jenis === "sampah_menumpuk") jenisLabel = "Sampah Menumpuk";
          else if (k.jenis === "lainnya") jenisLabel = "Keluhan Pelayanan";

          const createdTime = new Date(k.createdAt).getTime();
          const diffMinutes = Math.max(0, Math.floor((Date.now() - createdTime) / 60000));
          let slaText = "Baru saja";
          if (diffMinutes < 60) {
            slaText = `${diffMinutes} menit lalu`;
          } else if (diffMinutes < 1440) {
            slaText = `${Math.floor(diffMinutes / 60)} jam lalu`;
          } else {
            slaText = `${Math.floor(diffMinutes / 1440)} hari lalu`;
          }

          return {
            id: k.id,
            jenis: k.jenis,
            jenisLabel,
            deskripsi: maskTextPhone(k.deskripsi),
            foto: k.foto || null,
            status: k.status,
            tanggapan: k.tanggapan ? maskTextPhone(k.tanggapan) : null,
            createdAt: k.createdAt,
            updatedAt: k.updatedAt,
            slaText,
            pelanggan: {
              id: k.pelanggan.id,
              nama: k.pelanggan.nama,
              kodePelanggan: maskNomor(k.pelanggan.kodePelanggan || `UP-${k.pelanggan.id}`),
              // Nomor selalu dimask; nomor mentah tidak pernah dikirim ke klien.
              nomorMasked: maskNomor(k.pelanggan.noTelepon || k.pelanggan.kodePelanggan),
              alamat: k.pelanggan.alamat || "-",
              rtRw: k.pelanggan.rtRw || "-",
              patokanLokasi: k.pelanggan.patokanLokasi || "-",
              fotoRumah: k.pelanggan.fotoRumah || null,
              lat,
              lng,
              gmapsUrl,
              kelurahan: k.pelanggan.kelurahan?.nama || "-",
              wilayah: k.pelanggan.wilayah?.nama || "-",
              zona: k.pelanggan.wilayah?.zona?.nama || "-",
              jadwalHari: k.pelanggan.jadwal?.[0]?.hari || "-",
              rute: k.pelanggan.jadwal?.[0]?.rute?.nama || "-",
            },
          };
        });
      }
    } catch (errDb) {
      console.warn("[komplain-sync] DB fetch gagal:", errDb);
    }

    if (!dbSuccess && fs.existsSync(MASTER_FILE)) {
      // Cache JSON tidak punya tenantId yang dapat diverifikasi — jangan
      // menyajikannya lintas tenant. Hanya dipakai bila scope-nya jelas.
      try {
        const raw = JSON.parse(fs.readFileSync(MASTER_FILE, "utf8")) as Array<{
          tenantId?: string | null;
          pelanggan?: Record<string, unknown>;
          [k: string]: unknown;
        }>;
        complaints = raw
          .filter((row) => {
            const rowTenant = row.tenantId ?? null;
            if (context.isPilot) return rowTenant === context.tenantId || rowTenant === null;
            return rowTenant === context.tenantId;
          })
          .map((row) => ({
            ...row,
            deskripsi: maskTextPhone(row.deskripsi as string),
            pelanggan: {
              ...(row.pelanggan || {}),
              nomorMasked: maskNomor(
                (row.pelanggan?.phone as string) ||
                  (row.pelanggan?.noTelepon as string) ||
                  (row.pelanggan?.kodePelanggan as string)
              ),
            },
          }));
      } catch (errFile) {
        console.error("[komplain-sync] Gagal membaca master file komplain:", errFile);
      }
    }

    const cachedUpdates = readJsonCache(UPDATE_FILE, "wastepay-komplain-updates.json");
    const merged = (complaints as Array<Record<string, unknown>>).map((row) => {
      const upd = cachedUpdates[String(row.id)] as
        | { status?: string; tanggapan?: string; note?: string; fotoBukti?: string; isDone?: boolean; updatedAt?: string }
        | undefined;
      if (!upd) return row;
      const nextStatus = row.status === "selesai" ? "selesai" : upd.status || row.status;
      return {
        ...row,
        status: nextStatus,
        tanggapan: upd.tanggapan || upd.note || row.tanggapan,
        fotoBuktiSelesai: upd.fotoBukti || null,
        isDone: nextStatus === "selesai" || (upd.isDone ?? false),
        updatedAt: upd.updatedAt || row.updatedAt,
      };
    });

    return NextResponse.json(
      {
        success: true,
        count: merged.length,
        complaints: merged,
        updatedAt: new Date().toISOString(),
      },
      { headers: cors }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Kesalahan server internal";
    return NextResponse.json({ success: false, error: message }, { status: 500, headers: cors });
  }
}

export async function POST(request: Request) {
  const cors = getCorsHeaders(request);

  const ctxResult = await requireTenantContext(request, "petugas");
  if (!ctxResult.success) return ctxResult.response;
  const { context } = ctxResult;

  if (context.isCore) {
    return NextResponse.json(
      { success: false, error: "Endpoint ini hanya tersedia pada portal mitra operasional." },
      { status: 403, headers: cors }
    );
  }

  const key = rateKey(context, "post");
  if (!(await allowAttempt(key, { max: 60, windowMs: 15 * 60 * 1000 }))) {
    return NextResponse.json(
      {
        success: false,
        error: `Terlalu banyak permintaan. Coba lagi dalam ${retryAfterSeconds(key)} detik.`,
      },
      { status: 429, headers: cors }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const updatesPayload: Record<string, Record<string, unknown>> =
      (body.updates as Record<string, Record<string, unknown>>) || {};

    if (body.id) {
      updatesPayload[String(body.id)] = {
        status: body.status,
        note: body.note || body.tanggapan,
        tanggapan: body.tanggapan || body.note,
        fotoBukti: body.fotoBukti,
        isDone: body.isDone ?? body.status === "selesai",
        updatedAt: body.updatedAt || new Date().toISOString(),
      };
    }

    const existingUpdates = readJsonCache(UPDATE_FILE, "wastepay-komplain-updates.json");
    const merged = { ...existingUpdates, ...updatesPayload };

    let dbUpdatedCount = 0;

    for (const [idStr, upd] of Object.entries(updatesPayload)) {
      const id = parseInt(idStr, 10);
      if (isNaN(id)) continue;

      try {
        // Scope tenant: komplain milik tenant lain tidak akan ditemukan (404-like).
        const komplain = await prisma.komplain.findFirst({
          where: withTenantWhere({ id }, { tenantId: context.tenantId, isPilot: context.isPilot }),
          include: {
            pelanggan: {
              select: { id: true, nama: true, noTelepon: true },
            },
          },
        });

        if (!komplain) continue;

        let savedFoto = komplain.foto;
        if (upd.fotoBukti) {
          const persisted = await persistBase64Image(
            upd.fotoBukti as string,
            "komplain",
            context.tenantId
          );
          if (persisted) savedFoto = persisted;
        }

        const rawStatus = (upd.status as string) || komplain.status;
        let newStatus = rawStatus;
        if (
          rawStatus === "proses" ||
          rawStatus === "tunda_kapasitas" ||
          rawStatus === "kendala_akses"
        ) {
          newStatus = "diproses";
        } else if (rawStatus === "selesai") {
          newStatus = "selesai";
        }
        const newTanggapan = (upd.tanggapan as string) || (upd.note as string) || komplain.tanggapan;
        const hasPhotoChange = savedFoto !== komplain.foto;
        const hasFieldChange = newTanggapan !== komplain.tanggapan || hasPhotoChange;

        if (komplain.status === "selesai") {
          if (newStatus !== "selesai") {
            merged[idStr] = {
              ...(merged[idStr] || {}),
              status: "selesai",
              isDone: true,
              tanggapan: komplain.tanggapan,
            };
          } else if (hasFieldChange) {
            await prisma.komplain.update({
              where: { id: komplain.id },
              data: {
                tanggapan: newTanggapan,
                ...(hasPhotoChange ? { foto: savedFoto } : {}),
              },
            });
            dbUpdatedCount++;
          }
          continue;
        }

        if (newStatus === "selesai") {
          const claimed = await prisma.komplain.updateMany({
            where: withTenantWhere(
              { id: komplain.id, status: { not: "selesai" } },
              { tenantId: context.tenantId, isPilot: context.isPilot }
            ),
            data: {
              status: "selesai",
              tanggapan: newTanggapan,
              ...(hasPhotoChange ? { foto: savedFoto } : {}),
            },
          });

          if (claimed.count > 0) {
            dbUpdatedCount++;
            if (komplain.pelanggan?.noTelepon) {
              try {
                await kirimNotifUpdateKomplainPelanggan({
                  tiketId: komplain.id,
                  pelangganId: komplain.pelanggan.id,
                  namaPelanggan: komplain.pelanggan.nama,
                  noTelepon: komplain.pelanggan.noTelepon,
                  status: "selesai",
                  tanggapan: newTanggapan || "Sampah selesai diangkut oleh armada lapangan.",
                  tenantId: komplain.tenantId ?? context.tenantId,
                });
              } catch (errWa) {
                console.warn("[komplain-sync] Gagal kirim WA konfirmasi:", errWa);
              }
            }
          }
        } else if (newStatus !== komplain.status || hasFieldChange) {
          await prisma.komplain.update({
            where: { id: komplain.id },
            data: {
              status: newStatus,
              tanggapan: newTanggapan,
              ...(hasPhotoChange ? { foto: savedFoto } : {}),
            },
          });
          dbUpdatedCount++;
        }
      } catch (errDb) {
        console.warn(`[komplain-sync] Gagal update komplain #${id} di DB:`, errDb);
      }
    }

    writeJsonCacheAtomic(UPDATE_FILE, "wastepay-komplain-updates.json", merged);

    return NextResponse.json(
      {
        success: true,
        message: "Status komplain berhasil disimpan & disinkronkan!",
        count: Object.keys(merged).length,
        dbUpdatedCount,
        savedAt: new Date().toISOString(),
      },
      { headers: cors }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Kesalahan server internal";
    return NextResponse.json({ success: false, error: message }, { status: 500, headers: cors });
  }
}
