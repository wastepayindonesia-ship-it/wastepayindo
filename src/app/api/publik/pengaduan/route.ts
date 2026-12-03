import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { allowAttempt, retryAfterSeconds } from "@/lib/rate-limit";
import {
  isWaEnabled,
  kirimWhatsApp,
  resolveTenantWaDispatch,
  templateDisposisiKomplainPetugas,
  templateKonfirmasiPengaduanPelanggan,
} from "@/lib/wa";
import { formatRupiahSkylite, BULAN_INDO } from "@/lib/invoice-format";
import { persistBase64Image } from "@/lib/server/media-storage";
import { getTenantFromRequest, buildTenantFilter, getTenantAppUrl } from "@/lib/tenant";
import { getDefaultMapToken } from "@/lib/tv-token";
import { generateKomplainToken } from "@/lib/komplain-token";

const JENIS_VALID = ["tidak_diangkut", "sampah_menumpuk", "lainnya"];

function maskNamaPublik(nama: string | null | undefined): string {
  const clean = String(nama || "").trim();
  if (!clean) return "Pelanggan";
  return clean
    .split(/\s+/)
    .map((part) => {
      if (part.length <= 2) return part[0] + "*";
      if (part.length <= 4) return part.slice(0, 2) + "*".repeat(part.length - 2);
      return part.slice(0, 2) + "*".repeat(Math.min(4, part.length - 3)) + part.slice(-1);
    })
    .join(" ");
}

function maskTextPhone(text: string | null | undefined): string | null {
  if (!text) return text ?? null;
  return text.replace(/(08\d{2}|\+?628\d{2})([\d\s-]{5,12})\b/g, (full, prefix: string, rest: string) => {
    const digits = rest.replace(/\D/g, "");
    if (digits.length < 5) return full;
    const tail = digits.length >= 7 ? digits.slice(-4) : digits.slice(-3);
    return `${prefix}-xxxx-${tail}`;
  });
}

function normalizeAltPhone(rawAltPhone: string): string | null {
  const trimmed = rawAltPhone.trim();
  if (!trimmed || trimmed.includes("@")) return null;
  if (!/^[\d+\-\s()]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

const MAX_PENGADUAN_FOTO_LENGTH = 2_800_000;

function isValidPengaduanFotoInput(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/uploads/")) return !trimmed.includes("..");
  return (
    /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed) ||
    trimmed.startsWith("/9j/") ||
    trimmed.startsWith("/9j+") ||
    trimmed.startsWith("iVBORw0KGgo") ||
    trimmed.startsWith("UklGR")
  );
}

function buildPhoneCandidates(rawInput: string): string[] {
  const digits = rawInput.replace(/\D/g, "");
  if (digits.length < 7) return [];
  const candidates = new Set<string>([rawInput.trim(), digits]);
  if (digits.startsWith("0")) {
    candidates.add(`62${digits.slice(1)}`);
    candidates.add(`+62${digits.slice(1)}`);
  } else if (digits.startsWith("62")) {
    candidates.add(`0${digits.slice(2)}`);
    candidates.add(`+${digits}`);
  } else if (digits.startsWith("8")) {
    candidates.add(`0${digits}`);
    candidates.add(`62${digits}`);
    candidates.add(`+62${digits}`);
  }
  return Array.from(candidates);
}

export const dynamic = "force-dynamic";

/**
 * Pengaduan publik: pelanggan memasukkan KODE PELANGGAN atau NOMOR WHATSAPP lalu mengisi keluhan.
 * Komplain langsung muncul di peta admin (live view) sesuai tenant domain.
 */
export async function POST(request: Request) {
  const tenantCtx = await getTenantFromRequest(request);
  if (!tenantCtx.isValid || tenantCtx.isCore) {
    return NextResponse.json(
      { error: "Layanan pengaduan warga hanya tersedia pada portal mitra operasional." },
      { status: 403 }
    );
  }

  // Rate limit per IP: mencegah spam formulir publik
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const key = `pengaduan:${ip}`;
  if (!(await allowAttempt(key))) {
    const retry = retryAfterSeconds(key);
    return NextResponse.json(
      { error: `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(retry / 60)} menit.` },
      { status: 429, headers: { "Retry-After": String(retry) } }
    );
  }

  try {
    const body = await request.json();
    const rawLookup = String(body.kodePelanggan ?? body.noWa ?? "").trim();
    const rawAltPhone = body.kodePelanggan && body.noWa ? String(body.noWa).trim() : "";
    const kodePelanggan = rawLookup.toUpperCase();
    const phoneCandidates = buildPhoneCandidates(rawLookup);
    const jenis = JENIS_VALID.includes(body.jenis) ? body.jenis : "lainnya";
    const deskripsi = String(body.deskripsi ?? "").trim();
    const foto = body.foto && typeof body.foto === "string" && body.foto.trim() ? body.foto.trim() : null;

    if (!rawLookup) {
      return NextResponse.json({ error: "Nomor WhatsApp atau kode pelanggan wajib diisi." }, { status: 400 });
    }
    if (deskripsi.length < 10) {
      return NextResponse.json(
        { error: "Deskripsi keluhan minimal 10 karakter." },
        { status: 400 }
      );
    }
    if (deskripsi.length > 1000) {
      return NextResponse.json({ error: "Deskripsi maksimal 1000 karakter." }, { status: 400 });
    }
    if (foto) {
      if (foto.length > MAX_PENGADUAN_FOTO_LENGTH) {
        return NextResponse.json(
          { error: "Ukuran foto bukti melebihi batas maksimal (~2MB)." },
          { status: 400 }
        );
      }
      if (!isValidPengaduanFotoInput(foto)) {
        return NextResponse.json(
          { error: "Format foto bukti tidak valid. Gunakan JPG, PNG, atau WebP." },
          { status: 400 }
        );
      }
    }

    const matchOr = [
      { kodePelanggan },
      ...(phoneCandidates.length > 0 ? [{ noTelepon: { in: phoneCandidates } }] : []),
    ];

    const pelanggan = await prisma.pelanggan.findFirst({
      where: {
        AND: [
          buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot),
          { deletedAt: null },
          { OR: matchOr },
        ],
      },
      include: {
        kelurahan: { select: { id: true, nama: true } },
        wilayah: {
          select: {
            nama: true,
            zonaId: true,
            zona: {
              select: {
                id: true,
                nama: true,
                petugas: {
                  include: {
                    petugas: { select: { id: true, nama: true, noTelepon: true, aktif: true } },
                  },
                },
              },
            },
          },
        },
        jadwal: {
          where: { aktif: true },
          take: 1,
          include: {
            rute: {
              include: {
                petugas: { select: { id: true, nama: true, noTelepon: true, aktif: true } },
                kendaraan: { select: { id: true, nama: true, platNomor: true } },
              },
            },
          },
        },
        tagihan: {
          where: { deletedAt: null },
          orderBy: [{ tahun: "desc" }, { bulan: "desc" }],
          take: 3,
        },
      },
    });
    if (!pelanggan) {
      return NextResponse.json(
        { error: "Nomor WhatsApp atau kode pelanggan tidak ditemukan. Periksa kembali data terdaftar Anda." },
        { status: 404 }
      );
    }

    // 1. Anti-Double Complaint Guard:
    // Cek apakah pelanggan masih memiliki tiket aktif (status: baru | proses | diproses) dalam 24 jam terakhir
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const activeKomplain = await prisma.komplain.findFirst({
      where: {
        pelangganId: pelanggan.id,
        status: { in: ["baru", "proses", "diproses"] },
        createdAt: { gte: twentyFourHoursAgo },
      },
      select: { id: true, status: true, jenis: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });

    if (activeKomplain) {
      const statusLabel =
        activeKomplain.status === "baru"
          ? "Menunggu Penanganan Tim Armada"
          : "Sedang Ditindaklanjuti Tim Lapangan";
      return NextResponse.json(
        {
          error: `Anda sudah memiliki laporan pengaduan aktif (#KMP-${activeKomplain.id}) dengan status "${statusLabel}". Tim kami sedang menindaklanjuti laporan ini ke lokasi Anda. Mohon tunggu hingga laporan selesai sebelum membuat pengaduan baru.`,
          isDuplicate: true,
          activeTicket: {
            id: activeKomplain.id,
            status: activeKomplain.status,
            jenis: activeKomplain.jenis,
            createdAt: activeKomplain.createdAt,
          },
        },
        { status: 409 }
      );
    }

    // Cek duplikasi isi laporan yang sama persis dalam 24 jam terakhir
    const duplicateContent = await prisma.komplain.findFirst({
      where: {
        pelangganId: pelanggan.id,
        jenis,
        deskripsi,
        createdAt: { gte: twentyFourHoursAgo },
      },
      select: { id: true },
    });

    if (duplicateContent) {
      return NextResponse.json(
        {
          error: `Laporan pengaduan yang sama persis telah terdaftar sebelumnya (#KMP-${duplicateContent.id}). Laporan ganda tidak dapat dikirimkan.`,
          isDuplicate: true,
        },
        { status: 409 }
      );
    }

    // 2. Cari Petugas Lapangan / Driver Armada Penanggung Jawab Rute Pelanggan
    let assignedPetugas: { id: number; nama: string; noTelepon: string } | null = null;
    let namaArmada: string | null = null;

    // Prioritas 1: Petugas pada rute jadwal aktif rumah warga
    const rutePetugas = pelanggan.jadwal?.[0]?.rute?.petugas;
    if (rutePetugas && rutePetugas.aktif && rutePetugas.noTelepon) {
      assignedPetugas = rutePetugas;
      namaArmada =
        pelanggan.jadwal?.[0]?.rute?.kendaraan?.nama ||
        pelanggan.jadwal?.[0]?.rute?.nama ||
        null;
    }

    // Prioritas 2: Petugas zona wilayah
    if (!assignedPetugas) {
      const zonaPetugasList = pelanggan.wilayah?.zona?.petugas;
      const validZonaPetugas = zonaPetugasList?.find(
        (zp) => zp.petugas?.aktif && zp.petugas?.noTelepon
      )?.petugas;
      if (validZonaPetugas) {
        assignedPetugas = validZonaPetugas;
      }
    }

    // Prioritas 3: Fallback ke koordinator pengaduan tenant (hanya fallback ke env global untuk tenant pilot)
    const fallbackCoordinatorPhone =
      tenantCtx.tenant.branding.nomorPengaduan?.trim() ||
      (tenantCtx.isPilot ? process.env.PETUGAS_PENGADUAN_PHONE?.trim() : undefined);
    if (!assignedPetugas && fallbackCoordinatorPhone) {
      assignedPetugas = {
        id: 0,
        nama: "Koordinator Operasional",
        noTelepon: fallbackCoordinatorPhone,
      };
    }

    const resolvedTenantId =
      pelanggan.tenantId ?? (tenantCtx.isPilot ? tenantCtx.tenant.id : null);

    const savedFoto = await persistBase64Image(foto, "komplain", resolvedTenantId);
    const awalStatus = assignedPetugas ? "proses" : "baru";

    // Validasi & sanitasi nomor kontak alternatif (digits-only, tolak JID grup @g.us)
    const registeredPhones = new Set(
      buildPhoneCandidates(pelanggan.noTelepon || "")
    );
    const normalizedAlt = normalizeAltPhone(rawAltPhone);
    const altPhone =
      normalizedAlt &&
      rawAltPhone.trim().toUpperCase() !== pelanggan.kodePelanggan &&
      !registeredPhones.has(normalizedAlt)
        ? normalizedAlt
        : null;

    const initialTanggapan = assignedPetugas
      ? `Otomatis didisposisikan ke driver/petugas: ${assignedPetugas.nama}`
      : null;

    const komplain = await prisma.komplain.create({
      data: {
        jenis,
        deskripsi,
        foto: savedFoto || null,
        status: awalStatus,
        tanggapan: initialTanggapan,
        pelangganId: pelanggan.id,
        tenantId: resolvedTenantId,
      },
      select: { id: true, jenis: true, deskripsi: true, status: true, createdAt: true },
    });

    // Zona angkut
    const zonaAngkut =
      pelanggan.wilayah?.zona?.nama ||
      pelanggan.wilayah?.nama ||
      (pelanggan.kelurahan ? `Kel. ${pelanggan.kelurahan.nama}` : null) ||
      "-";

    // Google Maps link
    let googleMapsUrl: string | null = null;
    if (pelanggan.latitude && pelanggan.longitude) {
      googleMapsUrl = `https://www.google.com/maps?q=${pelanggan.latitude},${pelanggan.longitude}`;
    } else if (pelanggan.alamat) {
      const kotaLabel = tenantCtx.tenant.branding.kota ? `, ${tenantCtx.tenant.branding.kota}` : "";
      const q = `${pelanggan.alamat}${pelanggan.kelurahan?.nama ? `, Kel. ${pelanggan.kelurahan.nama}` : ""}${kotaLabel}`;
      googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    }

    // Lembar Peta PDF & Foto Rumah per Pelanggan (dengan Token Map Resmi)
    const mapToken = getDefaultMapToken();
    const rawHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    const baseUrl = tenantCtx.baseUrl || getTenantAppUrl(rawHost);
    const petaPdfUrl = `${baseUrl}/api/pelanggan/${pelanggan.id}/peta-pdf?t=${encodeURIComponent(mapToken)}`;
    const fotoKeluhanUrl = savedFoto ? `${baseUrl}${savedFoto}` : null;
    const komplainToken = generateKomplainToken(komplain.id, pelanggan.id);
    const selesaiUrl = `${baseUrl}/k/${komplain.id}?t=${komplainToken}`;

    const labelJenis =
      jenis === "tidak_diangkut"
        ? "Sampah Tidak Diangkut"
        : jenis === "sampah_menumpuk"
        ? "Sampah Menumpuk"
        : "Lainnya";

    // 3. Pengiriman WhatsApp Cerdas & Hemat Kuota (Group Blast Dihilangkan)
    // Hanya mengirim pesan tertarget via Device 2 ("cs") bila tersedia: (1) Petugas Lapangan, (2) Warga Pelapor (+ alternatif jika ada)
    let notifPetugasTerkirim = false;
    let notifWargaTerkirim = false;

    const tenantDispatch = isWaEnabled()
      ? await resolveTenantWaDispatch(resolvedTenantId, "cs")
      : { autoSend: false, apiKey: undefined };

    if (isWaEnabled() && tenantDispatch.autoSend) {
      const waOptions = tenantDispatch.apiKey ? { apiKey: tenantDispatch.apiKey } : undefined;
      const driverNotes = [
        namaArmada ? `Armada Penjemput: ${namaArmada}` : "",
        altPhone ? `Kontak Alternatif Warga: ${altPhone}` : "",
      ]
        .filter(Boolean)
        .join(" | ");

      // A. Disposisi Otomatis ke Driver / Petugas Lapangan
      if (assignedPetugas && assignedPetugas.noTelepon) {
        try {
          const tDisposisi = templateDisposisiKomplainPetugas({
            idKomplain: komplain.id,
            namaPetugas: assignedPetugas.nama,
            namaPelanggan: pelanggan.nama,
            kodePelanggan: pelanggan.kodePelanggan,
            noTeleponPelanggan: altPhone
              ? `${pelanggan.noTelepon || "-"} / Alt: ${altPhone}`
              : pelanggan.noTelepon,
            alamatPelanggan: pelanggan.alamat,
            patokanLokasi: pelanggan.patokanLokasi,
            zonaWilayah: zonaAngkut,
            googleMapsUrl,
            petaPdfUrl,
            fotoKeluhanUrl,
            jenisKomplain: labelJenis,
            deskripsi,
            catatanAdmin: driverNotes || undefined,
            waktuKomplain: komplain.createdAt || new Date(),
            selesaiUrl,
          });

          const hasilPetugas = await kirimWhatsApp(
            assignedPetugas.noTelepon,
            tDisposisi.pesan,
            waOptions
          );
          if (hasilPetugas.ok) {
            notifPetugasTerkirim = true;
          }

          // Catat ke log notifikasi
          await prisma.notifikasi.create({
            data: {
              tipe: "komplain_diteruskan",
              judul: tDisposisi.judul,
              pesan: tDisposisi.pesan,
              penerima: assignedPetugas.noTelepon,
              status: hasilPetugas.ok ? "terkirim" : "gagal",
              error: hasilPetugas.error,
              dikirimPada: hasilPetugas.ok ? new Date() : null,
              pelangganId: pelanggan.id,
              tenantId: resolvedTenantId,
            },
          });
        } catch (errPetugas) {
          console.error("[Pengaduan] Gagal auto-disposisi WA ke petugas:", errPetugas);
        }
      }

      // B. Konfirmasi Nomor Tiket ke Warga Pelapor (dan nomor alternatif bila berbeda)
      const citizenRecipients = [pelanggan.noTelepon, altPhone].filter(
        (num, idx, arr): num is string => Boolean(num) && arr.indexOf(num) === idx
      );
      for (const recipientPhone of citizenRecipients) {
        try {
          const tKonfirmasi = templateKonfirmasiPengaduanPelanggan({
            tiketId: komplain.id,
            namaPelanggan: pelanggan.nama,
            jenisPengaduan: labelJenis,
            deskripsi,
            namaPetugas: assignedPetugas ? assignedPetugas.nama : null,
            namaMitra: tenantCtx.tenant.branding.namaMitra,
            baseUrl,
          });

          const hasilWarga = await kirimWhatsApp(
            recipientPhone,
            tKonfirmasi.pesan,
            waOptions
          );
          if (hasilWarga.ok) {
            notifWargaTerkirim = true;
          }

          await prisma.notifikasi.create({
            data: {
              tipe: "komplain_konfirmasi_warga",
              judul: tKonfirmasi.judul,
              pesan: tKonfirmasi.pesan,
              penerima: recipientPhone,
              status: hasilWarga.ok ? "terkirim" : "gagal",
              error: hasilWarga.error,
              dikirimPada: hasilWarga.ok ? new Date() : null,
              pelangganId: pelanggan.id,
              tenantId: resolvedTenantId,
            },
          });
        } catch (errWarga) {
          console.error("[Pengaduan] Gagal kirim WA konfirmasi ke warga:", errWarga);
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        id: komplain.id,
        status: komplain.status,
        namaPelanggan: pelanggan.nama,
        kodePelanggan: pelanggan.kodePelanggan,
        assignedPetugas: assignedPetugas ? assignedPetugas.nama : null,
        notifPetugas: notifPetugasTerkirim,
        notifWarga: notifWargaTerkirim,
        petaPdfUrl,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/publik/pengaduan error:", err);
    return NextResponse.json({ error: "Gagal mengirim pengaduan. Coba lagi." }, { status: 500 });
  }
}

/**
 * GET /api/publik/pengaduan?telp=... atau ?kode=...
 * Memungkinkan warga memeriksa riwayat dan status tiket pengaduan aktif secara mandiri.
 */
export async function GET(request: Request) {
  const tenantCtx = await getTenantFromRequest(request);
  if (!tenantCtx.isValid || tenantCtx.isCore) {
    return NextResponse.json(
      { error: "Layanan pengaduan hanya tersedia pada portal mitra operasional." },
      { status: 403 }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const rateKey = `pengaduan-cek:${ip}`;
  if (!(await allowAttempt(rateKey, { max: 40, windowMs: 15 * 60 * 1000 }))) {
    const retry = retryAfterSeconds(rateKey);
    return NextResponse.json(
      { error: `Terlalu banyak permintaan pengecekan. Coba lagi dalam ${Math.ceil(retry / 60)} menit.` },
      { status: 429, headers: { "Retry-After": String(retry) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const q = String(
    searchParams.get("telp") ||
    searchParams.get("kode") ||
    searchParams.get("q") ||
    searchParams.get("noWa") ||
    searchParams.get("noTelepon") ||
    searchParams.get("phone") ||
    searchParams.get("kodePelanggan") ||
    ""
  ).trim();

  if (!q) {
    return NextResponse.json(
      { error: "Parameter nomor WhatsApp atau kode pelanggan wajib diisi." },
      { status: 400 }
    );
  }

  // 1. Cek apakah query adalah nomor tiket komplain langsung (misal: "12", "#12", "KMP-12", atau "#KMP-12")
  const numericCandidate = q.replace(/^#*(?:kmp-?)?/i, "").trim();
  const ticketId = Number(numericCandidate);
  if (!isNaN(ticketId) && ticketId > 0 && String(ticketId) === numericCandidate) {
    const directTicket = await prisma.komplain.findFirst({
      where: {
        id: ticketId,
        ...buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot),
      },
      include: {
        pelanggan: {
          select: { id: true, nama: true, kodePelanggan: true },
        },
      },
    });

    if (directTicket) {
      return NextResponse.json({
        nama: maskNamaPublik(directTicket.pelanggan?.nama),
        kodePelanggan: directTicket.pelanggan?.kodePelanggan || "-",
        komplain: [
          {
            id: directTicket.id,
            jenis: directTicket.jenis,
            deskripsi: directTicket.deskripsi,
            status: directTicket.status,
            tanggapan: maskTextPhone(directTicket.tanggapan),
            createdAt: directTicket.createdAt,
          },
        ],
      });
    }
  }

  // 2. Pencarian berdasarkan nomor telepon WhatsApp atau kode pelanggan
  const phoneCandidates = buildPhoneCandidates(q);
  const pelanggan = await prisma.pelanggan.findFirst({
    where: {
      AND: [
        buildTenantFilter(tenantCtx.tenant.id, tenantCtx.isPilot),
        { deletedAt: null },
        {
          OR: [
            { kodePelanggan: q.toUpperCase() },
            ...(phoneCandidates.length > 0 ? [{ noTelepon: { in: phoneCandidates } }] : []),
          ],
        },
      ],
    },
    select: {
      id: true,
      nama: true,
      kodePelanggan: true,
      komplain: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          jenis: true,
          deskripsi: true,
          status: true,
          tanggapan: true,
          createdAt: true,
        },
      },
    },
  });

  if (!pelanggan) {
    return NextResponse.json(
      { error: "Data pengaduan atau pelanggan tidak ditemukan pada sistem unit ini." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    nama: maskNamaPublik(pelanggan.nama),
    kodePelanggan: pelanggan.kodePelanggan,
    komplain: pelanggan.komplain.map((k) => ({
      ...k,
      tanggapan: maskTextPhone(k.tanggapan),
    })),
  });
}
