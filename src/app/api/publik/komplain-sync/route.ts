import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { persistBase64Image } from "@/lib/server/media-storage";
import { kirimNotifUpdateKomplainPelanggan } from "@/lib/server/komplain-notif";

export const dynamic = "force-dynamic";

const UPDATE_FILE = path.join(process.cwd(), "data", "komplain_updates.json");
const MASTER_FILE = path.join(process.cwd(), "data", "komplain_master.json");
const VALID_PINS = ["2026", "7788", "1234"];

function getCorsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-komplain-pin",
  };
}

function maskNomor(val: string | null | undefined): string {
  if (!val) return "-";
  const str = String(val).trim();
  const digits = str.replace(/\D/g, "");
  // Jika format nomor HP Indonesia (10-14 digit)
  if (digits.length >= 10 && (digits.startsWith("08") || digits.startsWith("628"))) {
    const prefix = digits.startsWith("628") ? "08" + digits.slice(3, 5) : digits.slice(0, 4);
    const suffix = digits.slice(-4);
    return `${prefix}-xxxx-${suffix}`;
  }
  // Jika format angka panjang (>= 8 digit)
  if (digits.length >= 8) {
    return `${digits.slice(0, 3)}-xxxx-${digits.slice(-3)}`;
  }
  // Jika kode teks seperti UP-0185
  if (str.length > 5) {
    return `${str.slice(0, 3)}xx${str.slice(-2)}`;
  }
  return str;
}

function maskTextPhone(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/(08\d{2}|\+?628\d{2})\d{4,6}(\d{4})/g, "$1-xxxx-$2");
}

function isAuthorizedPin(request: Request, bodyPin?: string | null) {
  const url = new URL(request.url);
  const headerPin = request.headers.get("x-komplain-pin");
  const queryPin = url.searchParams.get("pin");
  return (
    VALID_PINS.includes(headerPin || "") ||
    VALID_PINS.includes(queryPin || "") ||
    VALID_PINS.includes(bodyPin || "")
  );
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(),
  });
}

export async function GET(request: Request) {
  if (!isAuthorizedPin(request)) {
    return NextResponse.json(
      { success: false, error: "Akses Ditolak: PIN Otorisasi Dibutuhkan" },
      { status: 401, headers: getCorsHeaders() }
    );
  }

  try {
    let complaints: any[] = [];
    let dbSuccess = false;

    try {
      const dbKomplain = await prisma.komplain.findMany({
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
          const gmapsUrl = k.pelanggan.latitude && k.pelanggan.longitude
            ? `https://www.google.com/maps?q=${lat},${lng}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.pelanggan.alamat + " Depok")}`;

          let jenisLabel = "Sampah Tidak Diangkut";
          if (k.jenis === "sampah_menumpuk") jenisLabel = "Sampah Menumpuk";
          else if (k.jenis === "lainnya") jenisLabel = "Keluhan Pelayanan";

          // Hitung SLA human-readable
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
              nomorMasked: maskNomor(k.pelanggan.noTelepon || k.pelanggan.kodePelanggan),
              alamat: k.pelanggan.alamat || "-",
              rtRw: k.pelanggan.rtRw || "-",
              patokanLokasi: k.pelanggan.patokanLokasi || "-",
              fotoRumah: k.pelanggan.fotoRumah || null,
              lat,
              lng,
              gmapsUrl,
              kelurahan: k.pelanggan.kelurahan?.nama || "Kota Depok",
              wilayah: k.pelanggan.wilayah?.nama || "-",
              zona: k.pelanggan.wilayah?.zona?.nama || "-",
              jadwalHari: k.pelanggan.jadwal?.[0]?.hari || "-",
              rute: k.pelanggan.jadwal?.[0]?.rute?.nama || "-",
            },
          };
        });
      }
    } catch (dbErr) {
      console.warn("[komplain-sync] DB fetch skipped/failed, falling back to JSON:", dbErr);
    }

    // Fallback ke master file jika DB kosong atau gagal terkoneksi (mode offline-first)
    if (!dbSuccess && fs.existsSync(MASTER_FILE)) {
      try {
        const rawList = JSON.parse(fs.readFileSync(MASTER_FILE, "utf8"));
        complaints = rawList.map((k: any) => ({
          ...k,
          deskripsi: maskTextPhone(k.deskripsi),
          pelanggan: {
            ...k.pelanggan,
            kodePelanggan: maskNomor(k.pelanggan?.kodePelanggan),
            nomorMasked: maskNomor(k.pelanggan?.phone || k.pelanggan?.noTelepon || k.pelanggan?.kodePelanggan),
          },
        }));
      } catch (e) {
        console.error("Gagal membaca master file komplain:", e);
      }
    }

    // Ambil local updates yang tersimpan di file
    let updates: Record<string, any> = {};
    if (fs.existsSync(UPDATE_FILE)) {
      try {
        updates = JSON.parse(fs.readFileSync(UPDATE_FILE, "utf8"));
      } catch (e) {
        updates = {};
      }
    }

    // Gabungkan updates ke komplain (DB "selesai" tidak boleh diregresi oleh cache JSON lama)
    complaints = complaints.map((k) => {
      const up = updates[String(k.id)];
      if (up) {
        const effectiveStatus = k.status === "selesai" ? "selesai" : (up.status || k.status);
        return {
          ...k,
          status: effectiveStatus,
          tanggapan: up.tanggapan || up.note || k.tanggapan,
          fotoBuktiSelesai: up.fotoBukti || null,
          isDone: effectiveStatus === "selesai" ? true : (up.isDone ?? false),
          updatedAt: up.updatedAt || k.updatedAt,
        };
      }
      return k;
    });

    return NextResponse.json(
      {
        success: true,
        count: complaints.length,
        complaints,
        updatedAt: new Date().toISOString(),
      },
      { headers: getCorsHeaders() }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500, headers: getCorsHeaders() }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (!isAuthorizedPin(request, body.pin)) {
      return NextResponse.json(
        { success: false, error: "Akses Ditolak: PIN Otorisasi Dibutuhkan" },
        { status: 401, headers: getCorsHeaders() }
      );
    }

    // Mendukung update satuan maupun batch
    const updatesPayload: Record<string, any> = body.updates || {};
    if (body.id) {
      updatesPayload[String(body.id)] = {
        status: body.status,
        note: body.note || body.tanggapan,
        tanggapan: body.tanggapan || body.note,
        fotoBukti: body.fotoBukti,
        isDone: body.isDone ?? (body.status === "selesai"),
        updatedAt: body.updatedAt || new Date().toISOString(),
      };
    }

    // 1. Simpan ke JSON file (offline-resilient cache)
    let existingUpdates: Record<string, any> = {};
    if (fs.existsSync(UPDATE_FILE)) {
      try {
        existingUpdates = JSON.parse(fs.readFileSync(UPDATE_FILE, "utf8"));
      } catch (e) {
        existingUpdates = {};
      }
    }

    const merged = { ...existingUpdates, ...updatesPayload };

    // 2. Sinkronkan ke database PostgreSQL (Idempoten)
    let dbUpdatedCount = 0;
    const updateEntries = Object.entries(updatesPayload);

    for (const [idStr, upd] of updateEntries) {
      const id = parseInt(idStr, 10);
      if (isNaN(id)) continue;

      try {
        const komplain = await prisma.komplain.findUnique({
          where: { id },
          include: {
            pelanggan: {
              select: { id: true, nama: true, noTelepon: true },
            },
          },
        });

        if (komplain) {
          let savedFoto = komplain.foto;
          if (upd.fotoBukti) {
            const persisted = await persistBase64Image(upd.fotoBukti, "komplain");
            if (persisted) savedFoto = persisted;
          }

          let rawStatus = upd.status || komplain.status;
          let newStatus = rawStatus;
          if (rawStatus === "proses" || rawStatus === "tunda_kapasitas" || rawStatus === "kendala_akses") {
            newStatus = "diproses";
          } else if (rawStatus === "selesai") {
            newStatus = "selesai";
          }
          const newTanggapan = upd.tanggapan || upd.note || komplain.tanggapan;
          const hasPhotoChange = savedFoto !== komplain.foto;
          const hasFieldChange = newTanggapan !== komplain.tanggapan || hasPhotoChange;

          // Jangan regresi status komplain yang sudah selesai dari cache offline lama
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
                where: { id },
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
            // Atomic claim: hanya transaksi pertama yang mengubah status ke "selesai" yang boleh kirim WA
            const claimed = await prisma.komplain.updateMany({
              where: { id, status: { not: "selesai" } },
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
                    tenantId: komplain.tenantId,
                  });
                } catch (errWa) {
                  console.warn("[komplain-sync] Gagal kirim WA konfirmasi:", errWa);
                }
              }
            }
          } else if (newStatus !== komplain.status || hasFieldChange) {
            await prisma.komplain.update({
              where: { id },
              data: {
                status: newStatus,
                tanggapan: newTanggapan,
                ...(hasPhotoChange ? { foto: savedFoto } : {}),
              },
            });
            dbUpdatedCount++;
          }
        }
      } catch (errDb) {
        console.warn(`[komplain-sync] Gagal update komplain #${id} di DB:`, errDb);
      }
    }

    fs.mkdirSync(path.dirname(UPDATE_FILE), { recursive: true });
    fs.writeFileSync(UPDATE_FILE, JSON.stringify(merged, null, 2), "utf8");

    return NextResponse.json(
      {
        success: true,
        message: "Status komplain berhasil disimpan & disinkronkan!",
        count: Object.keys(merged).length,
        dbUpdatedCount,
        savedAt: new Date().toISOString(),
      },
      { headers: getCorsHeaders() }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500, headers: getCorsHeaders() }
    );
  }
}
