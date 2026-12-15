import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { checkSchemaReadiness } from "@/lib/db-patch";
import { persistBase64Image } from '@/lib/server/media-storage';
import { readJsonCache, writeJsonCacheAtomic } from '@/lib/server/ephemeral-json-cache';
import {
  buildPhoneVariants,
  deriveLiveUpdateFromPelanggan,
  evaluateFollowupHealth,
  isPhoneBasedKode,
  mapFollowupStatusToDbUpdate,
  toDisplayPhone,
  toWaPhone,
  type FollowupUpdatePayload,
} from '@/lib/followup-sync';

export const dynamic = 'force-dynamic';

const UPDATE_FILE = path.join(process.cwd(), 'data', 'followup_updates.json');
const MASTER_FILE = path.join(process.cwd(), 'data', 'followup_master.json');
const MASTER_FILE_FALLBACK = path.join(process.cwd(), 'data', 'followup_197_master.json');

/**
 * PIN lapangan (SEC-15).
 *
 * Sebelumnya ada fallback hardcoded `['2026','7788']` sehingga endpoint publik
 * yang mengembalikan PII pelanggan tetap bisa diakses walau env tidak diset.
 * Sekarang fail-closed: tanpa `FOLLOWUP_PINS`/`FOLLOWUP_PIN`, tidak ada PIN yang
 * sah dan seluruh permintaan ditolak.
 */
function getValidPins(): string[] {
  const envPins = (process.env.FOLLOWUP_PINS || process.env.FOLLOWUP_PIN || '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length >= 6); // PIN terlalu pendek mudah ditebak
  return envPins;
}

// Rate limit sederhana untuk mencegah brute-force PIN
const pinAttempts = new Map<string, { count: number; resetAt: number }>();
const PIN_WINDOW_MS = 5 * 60 * 1000;
const PIN_MAX_FAILURES = 10;
const PIN_MAP_MAX_ENTRIES = 2000;

function pruneExpiredPinAttempts(now: number) {
  for (const [key, rec] of pinAttempts.entries()) {
    if (now > rec.resetAt) {
      pinAttempts.delete(key);
    }
  }
  if (pinAttempts.size > PIN_MAP_MAX_ENTRIES) {
    const oldestKey = pinAttempts.keys().next().value;
    if (oldestKey) pinAttempts.delete(oldestKey);
  }
}

function getClientIp(request: Request): string {
  // Prioritaskan x-real-ip dari reverse proxy Caddy, bukan x-forwarded-for yang mudah dipalsukan
  const realIp = request.headers.get('x-real-ip');
  if (realIp && realIp.trim()) return realIp.trim();
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const rec = pinAttempts.get(ip);
  if (!rec) return false;
  if (now > rec.resetAt) {
    pinAttempts.delete(ip);
    return false;
  }
  return rec.count >= PIN_MAX_FAILURES;
}

function recordPinFailure(ip: string) {
  const now = Date.now();
  pruneExpiredPinAttempts(now);
  const rec = pinAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    pinAttempts.set(ip, { count: 1, resetAt: now + PIN_WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

function clearPinFailures(ip: string) {
  pinAttempts.delete(ip);
}

function isValidImageBuffer(buf: Buffer): boolean {
  if (buf.length < 20 || buf.length > 3 * 1024 * 1024) return false;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';
  return isJpeg || isPng || isWebp;
}

// Mutex in-process untuk mencegah lost-update pada penulisan followup_updates.json
let fileLockChain: Promise<void> = Promise.resolve();
function withUpdateFileLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = fileLockChain.then(fn, fn);
  fileLockChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function getMasterList(): any[] {
  const targetFile = fs.existsSync(MASTER_FILE) ? MASTER_FILE : MASTER_FILE_FALLBACK;
  if (fs.existsSync(targetFile)) {
    try {
      return JSON.parse(fs.readFileSync(targetFile, 'utf8'));
    } catch {
      return [];
    }
  }
  return [];
}

function readUpdateFile(): Record<string, any> {
  return readJsonCache(UPDATE_FILE, 'wastepay-followup-updates.json');
}

function writeUpdateFileAtomic(data: Record<string, any>) {
  writeJsonCacheAtomic(UPDATE_FILE, 'wastepay-followup-updates.json', data);
}

function getCorsHeaders(request?: Request) {
  const origin = request?.headers.get('origin') || '';
  const allowedOrigins = new Set([
    'https://upsheru.com',
    'https://www.upsheru.com',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) allowedOrigins.add(envUrl);
  const allowOrigin = allowedOrigins.has(origin) ? origin : (envUrl || 'https://upsheru.com');
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-followup-pin',
    Vary: 'Origin',
  };
}

/**
 * Scope tenant untuk endpoint ini (SEC-15).
 *
 * Dulu ada konstanta `UPSHERU_TENANT_SCOPE` hardcoded yang selalu menyertakan
 * `tenantId: null` (data legacy) untuk tenant mana pun. Sekarang scope harus
 * eksplisit: `FOLLOWUP_TENANT_ID` wajib diset, dan baris legacy `tenantId: null`
 * hanya ikut bila `FOLLOWUP_INCLUDE_LEGACY_NULL=1` diaktifkan secara sadar
 * (mis. masa transisi backfill pilot).
 */
function getTenantScope():
  | { OR: Array<{ tenantId: string } | { tenantId: null }> }
  | { tenantId: string }
  | null {
  const tenantId = (process.env.FOLLOWUP_TENANT_ID || '').trim();
  if (!tenantId) return null; // fail-closed: tanpa tenant eksplisit, tolak
  if (process.env.FOLLOWUP_INCLUDE_LEGACY_NULL === '1') {
    return { OR: [{ tenantId }, { tenantId: null }] };
  }
  return { tenantId };
}

function isAuthorizedPin(request: Request, bodyPin?: string | null) {
  const validPins = getValidPins();
  if (validPins.length === 0) return false; // fail-closed tanpa konfigurasi
  const headerPin = request.headers.get('x-followup-pin');
  const candidateHeader = typeof headerPin === 'string' ? headerPin.trim() : '';
  const candidateBody = typeof bodyPin === 'string' ? bodyPin.trim() : '';
  return validPins.includes(candidateHeader) || validPins.includes(candidateBody);
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function normalizeFotoUrl(id: number, fotoRumah: string | null): string | null {
  if (!fotoRumah || !fotoRumah.trim()) return null;
  const trimmed = fotoRumah.trim();
  if (trimmed.startsWith('data:image/') || trimmed.length > 500) {
    return `/api/pelanggan/${id}/foto`;
  }
  if (trimmed.startsWith('uploads/')) return `/${trimmed}`;
  if (!/^(https?:\/\/|\/(?!\/))/i.test(trimmed)) return null;
  return trimmed;
}

function buildFollowupWaUrl(
  nama: string,
  waPhone: string,
  displayPhone: string,
  kodePelanggan: string,
  nominal: number,
  kelurahan: string,
  hasWaMati: boolean,
  needsGps: boolean,
  needsFoto: boolean,
  hasTunggakan: boolean,
  firstInvoice?: string | null
): string {
  if (!waPhone) return '';
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const invoiceNo = firstInvoice || `INV/${kodePelanggan || displayPhone}/${ym}`;
  const invoiceUrl = `https://wastepay.id/bayar-tagihan?invoice=${encodeURIComponent(invoiceNo)}`;

  if (hasWaMati) {
    const msg = `Selamat siang Bapak/Ibu ${nama}, salam dari WastePay.id Kota Depok 🙏\n\nKami mengonfirmasi status layanan kebersihan di wilayah ${kelurahan}. Mohon bantuan konfirmasi nomor WA aktif Bapak/Ibu.\n\nTautan tagihan resmi:\n👉 ${invoiceUrl}\n\nTerima kasih. 🙏✨\n— WastePay.id`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  }

  if (hasTunggakan) {
    const msg = `🌿 *Pengingat Iuran Kebersihan — WastePay.id*\n\nYth. Bapak/Ibu *${nama}*,\n\nTerdapat tagihan iuran pengangkutan sampah sebesar *Rp ${Number(nominal).toLocaleString('id-ID')}* yang tercatat belum lunas.\n\nPembayaran praktis via QRIS otomatis:\n👉 ${invoiceUrl}\n\nAtau dapat dibayar tunai ke petugas armada keliling kami. Terima kasih 🙏✨\n— WastePay.id`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  }

  const missingParts = [
    needsGps ? 'titik koordinat GPS rumah' : '',
    needsFoto ? 'foto depan rumah/tempat sampah' : '',
  ]
    .filter(Boolean)
    .join(' & ');

  const msg = `🌿 *Kelengkapan Data Rute — WastePay.id*\n\nYth. Bapak/Ibu *${nama}* di *${kelurahan}*,\n\nTim armada kebersihan kami sedang melengkapi data ${missingParts || 'titik layanan'} agar pengangkutan sampah berjalan lancar.\n\nTerima kasih atas kerja sama Bapak/Ibu. 🙏✨\n— WastePay.id`;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
}

async function buildMergedServerState() {
  const tenantScope = getTenantScope();
  if (!tenantScope) {
    // Fail-closed: tanpa FOLLOWUP_TENANT_ID eksplisit, jangan menyentuh data.
    return {
      updates: {},
      liveCustomers: {},
      customers: [],
      unconfigured: true,
    };
  }

  const fileUpdates = readUpdateFile();
  const masterList = getMasterList();
  const masterMap = new Map<string, any>();
  const masterIdSet = new Set<number>();

  for (const c of masterList) {
    const cid = Number(c?.dbId || c?.id);
    if (!isNaN(cid) && cid > 0) {
      masterIdSet.add(cid);
      masterMap.set(String(cid), c);
    }
  }

  const fileIdSet = new Set<number>();
  for (const k of Object.keys(fileUpdates)) {
    const cid = Number(k);
    if (!isNaN(cid) && cid > 0) fileIdSet.add(cid);
  }

  const mergedUpdates: Record<string, any> = {};
  const liveCustomers: Record<string, any> = {};
  const compiledCustomers: any[] = [];

  try {
    await checkSchemaReadiness();
    const extraIds = Array.from(new Set([...masterIdSet, ...fileIdSet]));

    const dbList = await prisma.pelanggan.findMany({
      where: {
        deletedAt: null,
        ...(tenantScope as Record<string, unknown>),
        OR: [
          { status: 'aktif' },
          ...(extraIds.length > 0 ? [{ id: { in: extraIds } }] : []),
        ],
      },
      select: {
        id: true,
        nama: true,
        noTelepon: true,
        kodePelanggan: true,
        status: true,
        alamat: true,
        patokanLokasi: true,
        fotoRumah: true,
        latitude: true,
        longitude: true,
        koordinatAkurasi: true,
        koordinatSumber: true,
        skemaBayar: true,
        kondisiAkun: true,
        alasanKendala: true,
        catatan: true,
        terakhirFollowUp: true,
        updatedAt: true,
        kelurahan: { select: { nama: true } },
        _count: { select: { tagihan: true, pembayaran: true, anggotaKolektif: true } },
        tagihan: {
          where: {
            deletedAt: null,
            status: { in: ['belum_bayar', 'tunggakan'] },
          },
          select: {
            jumlah: true,
            noInvoice: true,
          },
          orderBy: [{ tahun: 'desc' }, { bulan: 'desc' }],
        },
      },
      orderBy: { id: 'asc' },
    });

    // Kumpulkan pool tetangga berkoordinat valid untuk pencarian tetangga terdekat
    const neighborPool = dbList
      .filter(
        (p) =>
          p.status === 'aktif' &&
          p.latitude != null &&
          p.longitude != null &&
          p.latitude !== 0 &&
          p.longitude !== 0 &&
          p.noTelepon &&
          p.noTelepon.trim().length >= 9
      )
      .map((p) => ({
        id: p.id,
        nama: p.nama,
        noHp: toDisplayPhone(p.noTelepon),
        waPhone: toWaPhone(p.noTelepon),
        alamat: p.alamat,
        lat: p.latitude!,
        lng: p.longitude!,
      }));

    for (const dbCust of dbList) {
      const idStr = String(dbCust.id);
      const health = evaluateFollowupHealth(dbCust);
      const hasFileUpdate = Boolean(fileUpdates[idStr]);
      const isInMaster = masterIdSet.has(dbCust.id);

      const includeInFollowup =
        (dbCust.status === 'aktif' && health.matrix.isBermasalah) ||
        hasFileUpdate ||
        isInMaster;

      if (!includeInFollowup) continue;

      const displayPhone = toDisplayPhone(dbCust.noTelepon);
      const waPhone = toWaPhone(dbCust.noTelepon);
      const fotoUrl = normalizeFotoUrl(dbCust.id, dbCust.fotoRumah);
      const kelurahanNama = dbCust.kelurahan?.nama || masterMap.get(idStr)?.kelurahan || 'Depok';
      const hasCoords =
        dbCust.latitude != null &&
        dbCust.longitude != null &&
        dbCust.latitude !== 0 &&
        dbCust.longitude !== 0;

      const gmapsUrl = hasCoords
        ? `https://www.google.com/maps?q=${dbCust.latitude},${dbCust.longitude}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${dbCust.nama} ${dbCust.alamat || ''} Depok`
          )}`;

      const waUrl = buildFollowupWaUrl(
        dbCust.nama,
        waPhone,
        displayPhone,
        dbCust.kodePelanggan,
        health.nominal,
        kelurahanNama,
        health.hasWaMati,
        health.needsGps,
        health.needsFoto,
        health.hasTunggakan,
        dbCust.tagihan[0]?.noInvoice
      );

      // Hitung tetangga terdekat secara live jika punya koordinat
      let tetangga = masterMap.get(idStr)?.tetangga || [];
      if (hasCoords) {
        const nearest = neighborPool
          .filter((n) => n.id !== dbCust.id)
          .map((n) => ({
            ...n,
            jarakMeter: haversineMeters(dbCust.latitude!, dbCust.longitude!, n.lat, n.lng),
          }))
          .filter((n) => n.jarakMeter <= 600)
          .sort((a, b) => a.jarakMeter - b.jarakMeter)
          .slice(0, 3)
          .map((t) => {
            const tMsg = `Halo ${t.nama}, maaf mengganggu waktunya sebentar. Kami dari pengelola WastePay.id ingin konfirmasi nomor kontak tetangga Anda, Bapak/Ibu ${dbCust.nama} di ${kelurahanNama}. Apakah ada nomor kontak terbaru beliau yang aktif? Terima kasih banyak sebelumnya. 🙏`;
            return {
              nama: t.nama,
              noHp: t.noHp,
              jarakMeter: t.jarakMeter,
              alamat: t.alamat,
              waUrl: `https://wa.me/${t.waPhone}?text=${encodeURIComponent(tMsg)}`,
            };
          });
        if (nearest.length > 0) tetangga = nearest;
      }

      const customerPayload = {
        id: dbCust.id,
        displayId: dbCust.id,
        nama: dbCust.nama,
        kodePelanggan: dbCust.kodePelanggan,
        phone: displayPhone,
        waPhone,
        kelurahan: kelurahanNama,
        nominal: health.nominal,
        tunggakanBulan: health.tunggakanBulan,
        catCode: health.catCode,
        catLabel: health.catLabel,
        isWaAktif: health.matrix.wa.status === 'aktif',
        waStatus: health.matrix.wa.status,
        waLabel: health.matrix.wa.label,
        gpsStatus: health.matrix.gps.status,
        gpsLabel: health.matrix.gps.label,
        fotoStatus: health.matrix.foto.status,
        fotoLabel: health.matrix.foto.label,
        fotoRumah: fotoUrl,
        tagihanStatus: health.matrix.tagihan.status,
        tagihanLabel: health.matrix.tagihan.label,
        hasWaMati: health.hasWaMati,
        needsGps: health.needsGps,
        needsFoto: health.needsFoto,
        hasTunggakan: health.hasTunggakan,
        isBermasalah: health.matrix.isBermasalah,
        skorKesehatan: health.matrix.skorKesehatan,
        arketipe: health.matrix.arketipe,
        arketipeLabel: health.matrix.arketipeLabel,
        rekomendasiAksi: health.matrix.rekomendasiAksi,
        status: dbCust.status,
        kondisiAkun: dbCust.kondisiAkun,
        alasanKendala: dbCust.alasanKendala,
        alamat: dbCust.alamat || '-',
        patokan: dbCust.patokanLokasi || '-',
        lat: dbCust.latitude,
        lng: dbCust.longitude,
        gmapsUrl,
        waUrl,
        tetangga,
        terakhirFollowUp: dbCust.terakhirFollowUp?.toISOString() || null,
      };

      liveCustomers[idStr] = customerPayload;
      compiledCustomers.push(customerPayload);

      const derived = deriveLiveUpdateFromPelanggan(dbCust, fileUpdates[idStr]);
      if (derived) {
        mergedUpdates[idStr] = derived;
      }
    }

    // Prioritas urutan: WA Mati -> Tunggakan -> Koordinat/Foto -> lainnya
    compiledCustomers.sort((a, b) => {
      const score = (x: any) =>
        (x.hasWaMati ? 0 : 100) +
        (x.hasTunggakan ? 0 : 20) +
        (x.needsGps ? 0 : 5) +
        (x.needsFoto ? 0 : 2);
      const diff = score(a) - score(b);
      return diff !== 0 ? diff : a.id - b.id;
    });
    compiledCustomers.forEach((c, idx) => {
      c.displayId = idx + 1;
    });
  } catch (dbErr: any) {
    console.warn('[followup-sync] Live DB read warning:', dbErr?.message);
    for (const [k, v] of Object.entries(fileUpdates)) {
      mergedUpdates[k] = v;
    }
  }

  return {
    updates: mergedUpdates,
    liveCustomers,
    customers: compiledCustomers,
  };
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const ip = getClientIp(request);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { success: false, error: 'Terlalu banyak percobaan PIN gagal. Coba lagi beberapa menit.' },
      { status: 429, headers: getCorsHeaders(request) }
    );
  }

  if (!isAuthorizedPin(request)) {
    recordPinFailure(ip);
    return NextResponse.json(
      { success: false, error: 'Akses Ditolak: PIN Otorisasi Salah atau Dibutuhkan' },
      { status: 401, headers: getCorsHeaders(request) }
    );
  }
  clearPinFailures(ip);

  try {
    const { updates, liveCustomers, customers } = await buildMergedServerState();
    return NextResponse.json(
      {
        success: true,
        updates,
        liveCustomers,
        customers,
        count: Object.keys(updates).length,
        totalCustomers: customers.length,
        fetchedAt: new Date().toISOString(),
      },
      { headers: getCorsHeaders(request) }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500, headers: getCorsHeaders(request) }
    );
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { success: false, error: 'Terlalu banyak percobaan PIN gagal. Coba lagi beberapa menit.' },
      { status: 429, headers: getCorsHeaders(request) }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: 'Payload JSON tidak valid' },
        { status: 400, headers: getCorsHeaders(request) }
      );
    }

    if (!isAuthorizedPin(request, typeof body.pin === 'string' ? body.pin : null)) {
      recordPinFailure(ip);
      return NextResponse.json(
        { success: false, error: 'Akses Ditolak: PIN Otorisasi Dibutuhkan' },
        { status: 401, headers: getCorsHeaders(request) }
      );
    }
    clearPinFailures(ip);

    const tenantScope = getTenantScope();
    if (!tenantScope) {
      return NextResponse.json(
        { success: false, error: 'Endpoint belum dikonfigurasi (FOLLOWUP_TENANT_ID kosong).' },
        { status: 503, headers: getCorsHeaders(request) }
      );
    }
    const tenantIdForScope = (process.env.FOLLOWUP_TENANT_ID || '').trim();

    const newUpdates = body.updates;
    if (!newUpdates || typeof newUpdates !== 'object' || Array.isArray(newUpdates)) {
      return NextResponse.json(
        { success: false, error: 'Format updates tidak valid' },
        { status: 400, headers: getCorsHeaders(request) }
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();

    const preparedEntries: Array<{
      idStr: string;
      dbCustId: number;
      updateData: Record<string, unknown>;
      fileEntry: {
        status: string;
        note: string;
        isDone: boolean;
        edit: { phone?: string; coords?: string; fotoRumah?: string };
        updatedAt: string;
      };
    }> = [];

    await checkSchemaReadiness();

    // Tahap 1: Validasi seluruh entri, simpan foto (jika ada), & cek konflik unik sebelum menulis ke DB
    for (const [idStr, upd] of Object.entries(newUpdates as Record<string, FollowupUpdatePayload>)) {
      if (!upd || typeof upd !== 'object' || Array.isArray(upd)) continue;

      const candidateId = Number(idStr);
      if (!candidateId || isNaN(candidateId) || candidateId <= 0) {
        return NextResponse.json(
          { success: false, error: `ID pelanggan #${idStr} tidak valid` },
          { status: 400, headers: getCorsHeaders(request) }
        );
      }

      const dbCust = await prisma.pelanggan.findFirst({
        where: {
          id: candidateId,
          deletedAt: null,
          ...(tenantScope as Record<string, unknown>),
        },
      });

      if (!dbCust) {
        return NextResponse.json(
          { success: false, error: `Pelanggan #${idStr} tidak ditemukan pada scope WastePay.id` },
          { status: 404, headers: getCorsHeaders(request) }
        );
      }

      const entryStatus = typeof upd.status === 'string' ? upd.status.trim() : '';
      const entryNote = typeof upd.note === 'string' ? upd.note.trim() : '';
      const entryIsDone = upd.isDone !== undefined ? Boolean(upd.isDone) : Boolean(entryStatus);

      let committedPhone: string | undefined =
        upd.edit && typeof upd.edit.phone === 'string' ? upd.edit.phone.trim() || undefined : undefined;
      const committedCoords: string | undefined =
        upd.edit && typeof upd.edit.coords === 'string' ? upd.edit.coords.trim() || undefined : undefined;

      let persistedFotoPath: string | undefined = undefined;
      if (upd.edit && typeof upd.edit.fotoRumah === 'string' && upd.edit.fotoRumah.trim().length > 0) {
        const rawFoto = upd.edit.fotoRumah.trim();
        const tenantKey = (dbCust.tenantId || tenantIdForScope).replace(/[^a-zA-Z0-9_-]/g, '_');
        const expectedPrefix = `/uploads/tenants/${tenantKey}/pelanggan/`;
        const isExistingOwnPath =
          rawFoto === `/api/pelanggan/${dbCust.id}/foto` ||
          (rawFoto.startsWith(expectedPrefix) && !rawFoto.includes('..'));

        if (isExistingOwnPath) {
          persistedFotoPath = undefined; // Sudah tersimpan di DB, tidak perlu tulis ulang
        } else {
          if (rawFoto.length > 4_200_000) {
            return NextResponse.json(
              { success: false, error: 'Ukuran foto terlalu besar (maksimal 3MB).' },
              { status: 413, headers: getCorsHeaders(request) }
            );
          }
          const match = rawFoto.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
          if (!match) {
            return NextResponse.json(
              { success: false, error: 'Format foto harus berupa data URI JPG, PNG, atau WebP.' },
              { status: 400, headers: getCorsHeaders(request) }
            );
          }
          const b64Clean = match[2].replace(/\s+/g, '');
          const decoded = Buffer.from(b64Clean, 'base64');
          if (!isValidImageBuffer(decoded)) {
            return NextResponse.json(
              { success: false, error: 'Berkas foto tidak valid atau ukuran melebihi 3MB.' },
              { status: 400, headers: getCorsHeaders(request) }
            );
          }
          const saved = await persistBase64Image(
            `data:image/${match[1].toLowerCase()};base64,${b64Clean}`,
            'pelanggan',
            dbCust.tenantId || tenantIdForScope
          );
          if (typeof saved !== 'string' || (!saved.startsWith('/uploads/') && !saved.startsWith('https://'))) {
            return NextResponse.json(
              { success: false, error: 'Gagal menyimpan berkas foto rumah ke server.' },
              { status: 500, headers: getCorsHeaders(request) }
            );
          }
          persistedFotoPath = saved;
        }
      }

      const { updateData, normalizedNewPhone, invalidNewPhone } = mapFollowupStatusToDbUpdate(
        dbCust,
        upd,
        now,
        persistedFotoPath
      );

      if ((entryStatus === 'nomor_baru' || entryStatus === 'update') && invalidNewPhone) {
        return NextResponse.json(
          { success: false, error: 'Nomor WhatsApp baru tidak valid (9–15 digit angka).' },
          { status: 400, headers: getCorsHeaders(request) }
        );
      }

      if (normalizedNewPhone) {
        const conflictVariants = buildPhoneVariants(normalizedNewPhone);
        const phoneTaken = await prisma.pelanggan.findFirst({
          where: {
            id: { not: dbCust.id },
            noTelepon: { in: conflictVariants },
          },
          select: { id: true, nama: true, tenantId: true, deletedAt: true },
        });

        if (phoneTaken) {
          const sameTenant =
            phoneTaken.tenantId === 'tenant-pilot-upsheru' || phoneTaken.tenantId === null;
          return NextResponse.json(
            {
              success: false,
              error: sameTenant
                ? `Nomor ${normalizedNewPhone} sudah terdaftar atas nama ${phoneTaken.nama}${
                    phoneTaken.deletedAt ? ' (arsip)' : ''
                  }.`
                : `Nomor ${normalizedNewPhone} sudah digunakan oleh akun lain.`,
            },
            { status: 409, headers: getCorsHeaders(request) }
          );
        }

        updateData.noTelepon = normalizedNewPhone;
        committedPhone = toDisplayPhone(normalizedNewPhone);

        if (isPhoneBasedKode(dbCust.kodePelanggan, dbCust.noTelepon)) {
          const kodeTaken = await prisma.pelanggan.findFirst({
            where: {
              id: { not: dbCust.id },
              kodePelanggan: normalizedNewPhone,
            },
            select: { id: true },
          });
          if (!kodeTaken) {
            updateData.kodePelanggan = normalizedNewPhone;
          }
        }
      }

      preparedEntries.push({
        idStr,
        dbCustId: dbCust.id,
        updateData,
        fileEntry: {
          status: entryStatus,
          note: entryNote,
          isDone: entryIsDone,
          edit: {
            phone: committedPhone,
            coords: committedCoords,
            fotoRumah: persistedFotoPath,
          },
          updatedAt: nowIso,
        },
      });
    }

    // Tahap 2: Eksekusi update database secara atomik dalam satu transaksi
    let dbUpdatedCount = 0;
    const fileEntriesToCommit: Record<string, any> = {};

    try {
      const updatedTimestampById = new Map<string, string>();
      if (preparedEntries.length > 0) {
        const txResults = await prisma.$transaction(
          preparedEntries.map((e) =>
            prisma.pelanggan.update({
              where: { id: e.dbCustId },
              data: e.updateData,
              select: { id: true, updatedAt: true },
            })
          )
        );
        dbUpdatedCount = txResults.length;
        txResults.forEach((row, idx) => {
          updatedTimestampById.set(preparedEntries[idx].idStr, row.updatedAt.toISOString());
        });
      }

      for (const entry of preparedEntries) {
        fileEntriesToCommit[entry.idStr] = {
          ...entry.fileEntry,
          updatedAt: updatedTimestampById.get(entry.idStr) || entry.fileEntry.updatedAt,
        };
      }
    } catch (prismaErr: any) {
      if (prismaErr?.code === 'P2002') {
        return NextResponse.json(
          { success: false, error: 'Nomor telepon atau kode pelanggan sudah digunakan oleh akun lain.' },
          { status: 409, headers: getCorsHeaders(request) }
        );
      }
      throw prismaErr;
    }

    await withUpdateFileLock(async () => {
      const existing = readUpdateFile();
      const merged: Record<string, any> = { ...existing };
      for (const [k, entry] of Object.entries(fileEntriesToCommit)) {
        const prevEdit = existing[k]?.edit || {};
        merged[k] = {
          ...entry,
          edit: {
            ...entry.edit,
            fotoRumah: entry.edit?.fotoRumah ?? prevEdit.fotoRumah,
          },
        };
      }
      writeUpdateFileAtomic(merged);
    });

    const { updates, liveCustomers, customers } = await buildMergedServerState();

    return NextResponse.json(
      {
        success: true,
        message: 'Data berhasil disinkronisasi ke server & database WastePay.id',
        updates,
        liveCustomers,
        customers,
        count: Object.keys(updates).length,
        totalCustomers: customers.length,
        dbUpdatedCount,
        savedAt: nowIso,
      },
      { headers: getCorsHeaders(request) }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Gagal menyinkronkan data' },
      { status: 500, headers: getCorsHeaders(request) }
    );
  }
}
