import fs from 'fs';
import { isReadOnlyDatabasePolicy } from './db/policy';
import { configuredAppMode } from './demo/config';
import { prisma } from './prisma';

import { getKontrolPrivateConfig } from '@/lib/server/kontrol-private-config';

export interface KontrolDbInfo {
  id: number;
  kodePelanggan: string;
  nama: string;
  status: string;
  alamat: string;
  kelurahan: string;
  wilayah: string;
  kategori: string;
  tarif: number;
}

export interface KontrolStaffInfo {
  role: string;
  jabatan: string;
  nama: string;
  catatan?: string;
}

export interface KontrolContact {
  id: string; // normalized phone (628xxx)
  phone: string; // 08xxx-xxxx-xxxx
  normPhone: string; // 628xxx
  savedName: string;
  publicName: string;
  displayName: string;
  isBusiness: boolean;
  source: 'hp_admin' | 'hp_petugas' | 'keduanya';
  sourceLabel: string;
  isRegistered: boolean;
  isStaff: boolean;
  blastStatus?: 'terkirim' | 'pending_resend' | 'belum_dikirim';
  labels: string[];
  indicatedArea: string;
  dbInfo?: KontrolDbInfo;
  staffInfo?: KontrolStaffInfo;
}

export interface DataKontrolSummary {
  totalKontak: number;
  sudahTerdaftar: number;
  belumTerdaftar: number;
  petugasDanKru: number;
  hpAdminCount: number;
  hpPetugasCount: number;
  keduanyaCount: number;
  berlabelKhususCount: number;
  blastTerkirimCount?: number;
  blastPendingResendCount?: number;
}

export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  let clean = raw.replace(/\D/g, '');
  if (clean.startsWith('08')) clean = '62' + clean.slice(1);
  else if (clean.startsWith('8')) clean = '62' + clean;
  return clean;
}

export function formatPhoneIndo(phone: string): string {
  if (!phone) return '-';
  let clean = phone.replace(/\D/g, '');
  if (clean.startsWith('62')) clean = '0' + clean.slice(2);
  if (clean.length >= 10) return clean.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
  return clean;
}

function splitCsvRow(line: string): string[] {
  const re = /(?:,|\n|^)("(?:(?:"")*[^"]*)*"|[^",\n]*|(?:\n|$))/g;
  const values: string[] = [];
  let match;
  while ((match = re.exec(line)) !== null) {
    let val = match[1];
    if (val === undefined) break;
    if (val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1).replace(/""/g, '"');
    }
    values.push(val);
    if (re.lastIndex >= line.length) break;
  }
  return values;
}

export function detectLocation(savedName: string): string {
  const s = savedName.toLowerCase();
  if (s.includes('tabroni')) return 'Blok Tabroni';
  if (s.includes('smp6') || s.includes('smp 6') || s.includes('smp.6')) return 'Blok Bawah Dmiles + SMP 6';
  if (s.includes('sasak')) return 'Blok Sasak';
  if (s.includes('ykp')) return 'Blok YKP Kelapa';
  if (s.includes('bakung')) return 'Blok Bakung';
  if (s.includes('setu')) return 'Blok Setu';
  if (s.includes('pete')) return 'Blok Pete';
  if (s.includes('niman') || s.includes('gg.niman')) return 'Blok Gg Niman';
  if (s.includes('kp.bulak') || s.includes('kp bulak') || s.includes('kampung bulak')) return 'Blok Kp Bulak';
  if (s.includes('kp.sawah') || s.includes('kp sawah') || s.includes('kampung sawah')) return 'Blok Kampung Sawah';
  if (s.includes('cilodong')) return 'Blok Jl. Raya Cilodong';
  if (s.includes('gang umar') || s.includes('gg umar') || s.includes('gg.umar') || s.includes('c8 umar') || s.includes('b2 gang umar')) return 'Blok Gang Umar';
  if (s.includes('santri')) return 'Perumahan Santri';
  if (s.includes('sarin') || s.includes('gg.sarin')) return 'Blok Sarin';
  if (s.includes('agisna')) return 'Blok Agisna';
  if (s.includes('bmk')) return 'Perumahan BMK';
  if (s.includes('thr')) return 'Blok THR';
  if (s.includes('kibeng')) return 'Blok Kibeng';
  if (s.includes('talang baduri')) return 'Blok Talang Baduri';
  if (s.includes('saphire') || s.includes('sapire')) return 'Perumahan Saphire';
  if (s.includes('trevista')) return 'Trevista Premier / D Miles';
  if (s.includes('desari')) return 'Cluster Desari Bawah';
  if (s.includes('berdikari')) return 'Perum Berdikari';
  if (s.includes('kebun duren')) return 'Kebun Duren';
  if (s.includes('mts')) return 'Blok MTS';
  return '-';
}

// Master Known Staff
// Legacy staff records are deployment-private and tenant-bound.

function deviceConfig(scope: KontrolScope) {
  const config = getKontrolPrivateConfig(scope.tenantId);
  return {
    admin: { ...config.devices.admin, token: process.env.WA_API_KEY?.trim() || '', isPrimaryAdmin: true },
    petugas: { ...config.devices.petugas, token: process.env.WA_API_KEY_PETUGAS?.trim() || '', isPrimaryAdmin: false },
  };
}
function publicDevices(devices: ReturnType<typeof deviceConfig>) {
  const describe = ({ token, ...metadata }: typeof devices.admin) => ({ ...metadata, configured: Boolean(token) });
  return { admin: describe(devices.admin), petugas: describe(devices.petugas) };
}

/**
 * Membaca data kontak dari berkas CSV / JSON di server
 */
export interface KontrolScope {
  tenantId: string;
  /** Legacy private contact files may be enabled only for the bound tenant. */
  isPilot?: boolean;
}

function scopeWhere(scope: KontrolScope): Record<string, unknown> {
  if (!scope.tenantId?.trim()) throw new Error('Konteks tenant wajib tersedia.');
  return { tenantId: scope.tenantId };
}

export async function getKontrolContacts(scope: KontrolScope): Promise<{
  contacts: KontrolContact[];
  summary: DataKontrolSummary;
  devices: ReturnType<typeof publicDevices>;
}> {
  const privateConfig = getKontrolPrivateConfig(scope.tenantId);
  const KNOWN_STAFF_RECORD = privateConfig.knownStaffRecord;
  const DEVICE_CONFIG = deviceConfig(scope);
  const tenantWhere = scopeWhere(scope);

  // 1. Ambil data database Pelanggan secara LIVE (wajib ter-scope tenant)
  const allDbPelanggan = await prisma.pelanggan.findMany({
    where: { ...tenantWhere, deletedAt: null },
    select: {
      id: true,
      nama: true,
      noTelepon: true,
      kodePelanggan: true,
      status: true,
      alamat: true,
      kategori: true,
      customTarif: true,
      kelurahan: { select: { nama: true } },
      wilayah: { select: { nama: true } },
    },
  });

  const dbByPhone = new Map<string, typeof allDbPelanggan[0]>();
  const dbByKode = new Map<string, typeof allDbPelanggan[0]>();
  for (const p of allDbPelanggan) {
    const np = normalizePhone(p.noTelepon);
    if (np) dbByPhone.set(np, p);
    const nk = normalizePhone(p.kodePelanggan);
    if (nk) dbByKode.set(nk, p);
  }

  // 2. Ambil data Petugas & User DB (ter-scope tenant)
  const dbPetugas = await prisma.petugas.findMany({
    where: { ...tenantWhere, deletedAt: null },
    include: { user: { select: { id: true, nama: true, role: true, noTelepon: true } } },
  });
  const dbUsers = await prisma.user.findMany({
    where: { tenantId: scope.tenantId },
    select: { id: true, nama: true, role: true, noTelepon: true },
  });

  const staffMap = new Map<string, KontrolStaffInfo>();
  for (const [p, info] of Object.entries(KNOWN_STAFF_RECORD)) {
    staffMap.set(p, info);
  }
  for (const p of dbPetugas) {
    const np = normalizePhone(p.noTelepon);
    if (np && !staffMap.has(np)) {
      staffMap.set(np, {
        role: p.user?.role || 'petugas',
        nama: p.nama,
        jabatan: p.jabatan || 'Petugas Lapangan',
        catatan: `Petugas ID: ${p.id}`,
      });
    }
  }
  for (const u of dbUsers) {
    const nu = normalizePhone(u.noTelepon);
    if (nu && !staffMap.has(nu)) {
      staffMap.set(nu, {
        role: u.role,
        nama: u.nama,
        jabatan: u.role.toUpperCase(),
        catatan: `User ID: ${u.id}`,
      });
    }
  }

  // 3. Baca data HP Admin
  const contactsMap = new Map<string, {
    rawPhone: string;
    savedName: string;
    publicName: string;
    isBusiness: boolean;
    labels: string[];
    sourceAdmin: boolean;
    sourcePetugas: boolean;
  }>();

  // Berkas CSV ini berisi kontak pribadi operator pilot; mitra lain tidak boleh membacanya.
  const adminCsvPaths = scope.isPilot && privateConfig.tenantId === scope.tenantId
    ? [
        (privateConfig.sources[0] || ''),
        (privateConfig.sources[3] || ''),
      ]
    : [];
  for (const p of adminCsvPaths) {
    if (fs.existsSync(p)) {
      const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(l => l.trim().length > 0);
      for (let i = 1; i < lines.length; i++) {
        const v = splitCsvRow(lines[i]);
        if (v.length < 3) continue;
        const rawPhone = (v[2] || '').trim();
        const norm = normalizePhone(rawPhone);
        if (!norm || norm.length < 9) continue;
        if (norm.includes('1313555') || (v[0] && v[0] !== '62' && v[0] !== 'ID')) continue; // skip non-indo

        const savedName = (v[5] || '').trim();
        const publicName = (v[6] || '').trim();
        const isBusiness = v[7] === 'true';
        let labels: string[] = [];
        if (v[9] && v[9] !== '[]') {
          try {
            const parsed = JSON.parse(v[9]);
            if (Array.isArray(parsed)) labels = parsed;
          } catch {
            labels = [v[9]];
          }
        }

        if (!contactsMap.has(norm)) {
          contactsMap.set(norm, {
            rawPhone,
            savedName,
            publicName,
            isBusiness,
            labels,
            sourceAdmin: true,
            sourcePetugas: false,
          });
        } else {
          const cur = contactsMap.get(norm)!;
          cur.sourceAdmin = true;
          if (labels.length > 0) cur.labels = Array.from(new Set([...cur.labels, ...labels]));
          if (!cur.savedName && savedName) cur.savedName = savedName;
          if (!cur.publicName && publicName) cur.publicName = publicName;
        }
      }
      break;
    }
  }

  // 4. Baca data HP Petugas Survei
  const petugasCsvPaths = [
    (privateConfig.sources[1] || ''),
    (privateConfig.sources[2] || ''),
  ];
  for (const p of petugasCsvPaths) {
    if (fs.existsSync(p)) {
      const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(l => l.trim().length > 0);
      for (let i = 1; i < lines.length; i++) {
        const v = splitCsvRow(lines[i]);
        if (v.length < 3) continue;
        let rawPhone = (v[2] || '').trim();
        if (p.includes('target_pelanggan_belum_terdaftar.csv')) {
          rawPhone = (v[2] || v[1] || '').trim();
        }
        const norm = normalizePhone(rawPhone);
        if (!norm || norm.length < 9) continue;
        if (norm.includes('1313555') || (v[0] && v[0] !== '62' && v[0] !== 'ID' && !v[0].startsWith('+62'))) continue;

        let savedName = (v[5] || '').trim();
        let publicName = (v[6] || '').trim();
        let isBusiness = v[7] === 'true';
        let labels: string[] = [];
        if (v[9] && v[9] !== '[]') {
          try {
            const parsed = JSON.parse(v[9]);
            if (Array.isArray(parsed)) labels = parsed;
          } catch {
            labels = [v[9]];
          }
        }
        if (p.includes('target_pelanggan_belum_terdaftar.csv')) {
          savedName = (v[3] || '').trim();
          publicName = (v[4] || '').trim();
          isBusiness = (v[5] || '').includes('Bisnis');
        }

        if (!contactsMap.has(norm)) {
          contactsMap.set(norm, {
            rawPhone,
            savedName,
            publicName,
            isBusiness,
            labels,
            sourceAdmin: false,
            sourcePetugas: true,
          });
        } else {
          const cur = contactsMap.get(norm)!;
          cur.sourcePetugas = true;
          if (labels.length > 0) cur.labels = Array.from(new Set([...cur.labels, ...labels]));
          if (!cur.savedName && savedName) cur.savedName = savedName;
          if (!cur.publicName && publicName) cur.publicName = publicName;
        }
      }
      break;
    }
  }

  // 5. Muat checkpoint status blast terkirim & 520 target tertunda
  const alreadySent = new Set<string>();
  const checkpointFiles = [
    (privateConfig.sources[4] || ''),
    (privateConfig.sources[5] || ''),
  ];
  for (const cf of checkpointFiles) {
    if (fs.existsSync(cf)) {
      try {
        const arr = JSON.parse(fs.readFileSync(cf, 'utf8'));
        if (Array.isArray(arr)) {
          arr.forEach((p) => alreadySent.add(normalizePhone(p)));
          break;
        }
      } catch {}
    }
  }

  const pending520Set = new Set<string>();
  const pendingFile = (privateConfig.sources[6] || '');
  if (fs.existsSync(pendingFile)) {
    try {
      const arr = JSON.parse(fs.readFileSync(pendingFile, 'utf8'));
      if (Array.isArray(arr)) {
        arr.forEach((item: any) => pending520Set.add(normalizePhone(item.normPhone || item.phone)));
      }
    } catch {}
  }

  // 6. Rakit kontak hasil gabungan dengan Live DB Matching
  const contactList: KontrolContact[] = [];

  let countSudah = 0;
  let countBelum = 0;
  let countStaff = 0;
  let countAdmin = 0;
  let countPetugas = 0;
  let countKeduanya = 0;
  let countBerlabel = 0;
  let countBlastTerkirim = 0;
  let countBlastPending = 0;

  for (const [normPhone, c] of contactsMap.entries()) {
    const isStaff = staffMap.has(normPhone) ||
      c.savedName.toLowerCase().startsWith('team ') ||
      c.savedName.toLowerCase().includes('knek') ||
      c.savedName.toLowerCase().includes('driver') ||
      c.savedName.toLowerCase().includes('bang heru');

    const dbMatch = dbByPhone.get(normPhone) || dbByKode.get(normPhone);
    const isRegistered = !!dbMatch;

    let source: 'hp_admin' | 'hp_petugas' | 'keduanya' = 'hp_admin';
    let sourceLabel = 'HP Admin';
    if (c.sourceAdmin && c.sourcePetugas) {
      source = 'keduanya';
      sourceLabel = 'HP Admin & Petugas';
      countKeduanya++;
    } else if (c.sourcePetugas) {
      source = 'hp_petugas';
      sourceLabel = 'HP Petugas (Novi)';
      countPetugas++;
    } else {
      countAdmin++;
    }

    if (isStaff) countStaff++;
    else if (isRegistered) countSudah++;
    else countBelum++;

    if (c.labels.length > 0) countBerlabel++;

    let blastStatus: 'terkirim' | 'pending_resend' | 'belum_dikirim' = 'belum_dikirim';
    if (alreadySent.has(normPhone)) {
      blastStatus = 'terkirim';
      countBlastTerkirim++;
    } else if (pending520Set.has(normPhone) || (!isStaff && !isRegistered && c.sourcePetugas)) {
      blastStatus = 'pending_resend';
      countBlastPending++;
    }

    const dispName = c.savedName && c.savedName !== '-' 
      ? c.savedName 
      : (c.publicName && c.publicName !== '-' ? c.publicName : formatPhoneIndo(normPhone));

    const item: KontrolContact = {
      id: normPhone,
      phone: formatPhoneIndo(normPhone),
      normPhone,
      savedName: c.savedName || '-',
      publicName: c.publicName || '-',
      displayName: dispName,
      isBusiness: c.isBusiness,
      source,
      sourceLabel,
      isRegistered,
      isStaff,
      blastStatus,
      labels: c.labels,
      indicatedArea: detectLocation(c.savedName),
      dbInfo: dbMatch ? {
        id: dbMatch.id,
        kodePelanggan: dbMatch.kodePelanggan,
        nama: dbMatch.nama,
        status: dbMatch.status,
        alamat: dbMatch.alamat || '-',
        kelurahan: dbMatch.kelurahan?.nama || '-',
        wilayah: dbMatch.wilayah?.nama || '-',
        kategori: dbMatch.kategori,
        tarif: dbMatch.customTarif || (dbMatch.kategori === 'level_1' ? 40000 : 50000),
      } : undefined,
      staffInfo: isStaff ? (staffMap.get(normPhone) || {
        role: 'petugas',
        nama: dispName,
        jabatan: 'Tim Lapangan / Kru',
        catatan: 'Terdeteksi dari nama kontak',
      }) : undefined,
    };

    contactList.push(item);
  }

  // Sort: belum terdaftar di atas, kemudian yang punya indikasi wilayah, kemudian nama
  contactList.sort((a, b) => {
    if (a.isStaff !== b.isStaff) return a.isStaff ? 1 : -1;
    if (a.isRegistered !== b.isRegistered) return a.isRegistered ? 1 : -1;
    if (a.labels.length !== b.labels.length) return b.labels.length - a.labels.length;
    return a.displayName.localeCompare(b.displayName);
  });

  return {
    contacts: contactList,
    summary: {
      totalKontak: contactList.length,
      sudahTerdaftar: countSudah,
      belumTerdaftar: countBelum,
      petugasDanKru: countStaff,
      hpAdminCount: countAdmin,
      hpPetugasCount: countPetugas,
      keduanyaCount: countKeduanya,
      berlabelKhususCount: countBerlabel,
      blastTerkirimCount: countBlastTerkirim,
      blastPendingResendCount: countBlastPending,
    },
    devices: publicDevices(DEVICE_CONFIG),
  };
}

/**
 * Eksekusi Blast WhatsApp dengan Routing Nomor Pengirim Masing-Masing
 */
export async function sendBlastWaWithRouting(params: {
  targets: Array<{
    phone: string;
    name?: string;
    source?: 'hp_admin' | 'hp_petugas' | 'keduanya';
    wilayah?: string;
  }>;
  messageTemplate: string;
  senderMode?: 'auto' | 'hp_petugas' | 'hp_admin';
  customToken?: string;
  delayMs?: number;
  dryRun?: boolean;
  scope: KontrolScope;
}): Promise<{
  totalRequested: number;
  totalSent: number;
  totalSkipped: number;
  totalFailed: number;
  details: Array<{
    phone: string;
    senderUsed: string;
    status: 'sent' | 'skipped' | 'failed';
    reason?: string;
  }>;
}> {
  const { targets, messageTemplate, senderMode = 'auto', dryRun = false, delayMs = 1500 } = params;
  if (!dryRun && (configuredAppMode() === 'demo' || process.env.WASTEPAY_WA_EXECUTION_ENABLED !== 'yes' ||
      isReadOnlyDatabasePolicy() || process.env.VERCEL_ENV === 'preview')) {
    throw new Error('Pengiriman WhatsApp belum diotorisasi.');
  }

  // Verifikasi exclusion list (Admin, Petugas, Owner)
  const KNOWN_STAFF_RECORD = getKontrolPrivateConfig(params.scope.tenantId).knownStaffRecord;
  const DEVICE_CONFIG = deviceConfig(params.scope);
  const exclusionSet = new Set(Object.keys(KNOWN_STAFF_RECORD));

  // Verifikasi live registered DB untuk safety: jangan kirim blast pendaftaran ke yang sudah daftar!
  // Ter-scope tenant agar status "sudah terdaftar" tidak diambil dari data tenant lain.
  const allDb = await prisma.pelanggan.findMany({
    where: scopeWhere(params.scope),
    select: { noTelepon: true, kodePelanggan: true },
  });
  const registeredSet = new Set<string>();
  for (const p of allDb) {
    const np = normalizePhone(p.noTelepon);
    if (np) registeredSet.add(np);
    const nk = normalizePhone(p.kodePelanggan);
    if (nk) registeredSet.add(nk);
  }

  let totalSent = 0;
  let totalSkipped = 0;
  let totalFailed = 0;
  const details: Array<{
    phone: string;
    senderUsed: string;
    status: 'sent' | 'skipped' | 'failed';
    reason?: string;
  }> = [];

  for (const target of targets) {
    const norm = normalizePhone(target.phone);
    if (!norm) {
      totalSkipped++;
      details.push({ phone: target.phone, senderUsed: '-', status: 'skipped', reason: 'Nomor tidak valid' });
      continue;
    }

    // Safety 1: Staf / Admin / Kru
    if (exclusionSet.has(norm)) {
      totalSkipped++;
      const staffInfo = KNOWN_STAFF_RECORD[norm];
      details.push({
        phone: norm,
        senderUsed: '-',
        status: 'skipped',
        reason: `Nomor internal / kru / admin (${staffInfo?.nama || 'Petugas'})`,
      });
      continue;
    }

    // Safety 2: Sudah Terdaftar di DB
    if (registeredSet.has(norm)) {
      totalSkipped++;
      details.push({ phone: norm, senderUsed: '-', status: 'skipped', reason: 'Sudah terdaftar aktif di database' });
      continue;
    }

    // Tentukan nomor pengirim & token
    let chosenSender = DEVICE_CONFIG.petugas;
    if (senderMode === 'hp_admin') {
      chosenSender = DEVICE_CONFIG.admin;
    } else if (senderMode === 'hp_petugas') {
      chosenSender = DEVICE_CONFIG.petugas;
    } else {
      // 'auto': Gunakan nomor sesuai asal kontak agar konsumen tidak bingung!
      if (target.source === 'hp_admin') {
        chosenSender = DEVICE_CONFIG.admin;
      } else {
        chosenSender = DEVICE_CONFIG.petugas;
      }
    }

    const tokenToUse = params.customToken?.trim() || chosenSender.token;

    // Format pesan
    const cleanName = target.name && target.name !== '-' ? target.name : 'Pelanggan Setia WastePay.id';
    const cleanWilayah = target.wilayah && target.wilayah !== '-' ? target.wilayah : 'lingkungan Anda';
    const personalizedMessage = messageTemplate
      .replace(/\{nama\}/gi, cleanName)
      .replace(/\{wilayah\}/gi, cleanWilayah)
      .replace(/\{link_daftar\}/gi, 'https://wastepay.id/daftar');

    if (dryRun) {
      totalSent++;
      details.push({ phone: norm, senderUsed: chosenSender.phone, status: 'sent' });
      continue;
    }

    try {
      const fonnteUrl = process.env.WA_API_URL?.trim() || 'https://api.fonnte.com/send';
      const res = await fetch(fonnteUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: tokenToUse,
        },
        body: JSON.stringify({
          target: norm,
          message: personalizedMessage,
          countryCode: '62',
        }),
      });

      const resData = await res.json().catch(() => null);

      if (res.ok && resData && resData.status !== false) {
        totalSent++;
        details.push({ phone: norm, senderUsed: chosenSender.phone, status: 'sent' });
      } else {
        totalFailed++;
        details.push({
          phone: norm,
          senderUsed: chosenSender.phone,
          status: 'failed',
          reason: resData?.reason || resData?.message || `HTTP ${res.status}`,
        });
      }
    } catch (err) {
      totalFailed++;
      details.push({
        phone: norm,
        senderUsed: chosenSender.phone,
        status: 'failed',
        reason: err instanceof Error ? err.message : 'Network error',
      });
    }

    // Anti-flood throttling (hanya jika pengiriman sungguhan)
    if (!dryRun && delayMs > 0 && targets.length > 1) {
      await new Promise(r => setTimeout(r, delayMs));
    }
  }

  return {
    totalRequested: targets.length,
    totalSent,
    totalSkipped,
    totalFailed,
    details,
  };
}
