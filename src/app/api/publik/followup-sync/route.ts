import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { ensureKesehatanSchema } from '@/lib/db-patch';

export const dynamic = 'force-dynamic';

const UPDATE_FILE = path.join(process.cwd(), 'data', 'followup_updates.json');
const MASTER_FILE = path.join(process.cwd(), 'data', 'followup_master.json');
const MASTER_FILE_FALLBACK = path.join(process.cwd(), 'data', 'followup_197_master.json');
const VALID_PINS = ['2026', '7788'];

let masterListCache: any[] | null = null;
function getMasterList() {
  if (masterListCache) return masterListCache;
  const targetFile = fs.existsSync(MASTER_FILE) ? MASTER_FILE : MASTER_FILE_FALLBACK;
  if (fs.existsSync(targetFile)) {
    try {
      masterListCache = JSON.parse(fs.readFileSync(targetFile, 'utf8'));
      return masterListCache;
    } catch (e) {
      return [];
    }
  }
  return [];
}

function getCorsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-followup-pin',
  };
}

function isAuthorizedPin(request: Request, bodyPin?: string | null) {
  const url = new URL(request.url);
  const headerPin = request.headers.get('x-followup-pin');
  const queryPin = url.searchParams.get('pin');
  return (
    VALID_PINS.includes(headerPin || '') ||
    VALID_PINS.includes(queryPin || '') ||
    VALID_PINS.includes(bodyPin || '')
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
      { success: false, error: 'Akses Ditolak: PIN Otorisasi Dibutuhkan' },
      { status: 401, headers: getCorsHeaders() }
    );
  }

  try {
    let data = {};
    if (fs.existsSync(UPDATE_FILE)) {
      data = JSON.parse(fs.readFileSync(UPDATE_FILE, 'utf8'));
    }
    return NextResponse.json(
      { success: true, updates: data, count: Object.keys(data).length },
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
        { success: false, error: 'Akses Ditolak: PIN Otorisasi Dibutuhkan' },
        { status: 401, headers: getCorsHeaders() }
      );
    }

    const newUpdates = body.updates || {};

    let existing = {};
    if (fs.existsSync(UPDATE_FILE)) {
      try {
        existing = JSON.parse(fs.readFileSync(UPDATE_FILE, 'utf8'));
      } catch (e) {
        existing = {};
      }
    }

    const merged = { ...existing, ...newUpdates };
    fs.mkdirSync(path.dirname(UPDATE_FILE), { recursive: true });
    fs.writeFileSync(UPDATE_FILE, JSON.stringify(merged, null, 2), 'utf8');

    // 🗄️ Sinkronisasi Permanen ke Database PostgreSQL (Idempoten & Non-blocking)
    let dbUpdatedCount = 0;
    try {
      await ensureKesehatanSchema();
      const masterList = getMasterList() || [];
      const masterMap = new Map();
      masterList.forEach((c: any) => masterMap.set(String(c.id), c));

      const updateEntries = Object.entries(newUpdates);
      for (const [idStr, upd] of updateEntries) {
        const u = upd as any;
        const masterCust = masterMap.get(idStr);
        if (!masterCust) continue;

        const phone = masterCust.phone ? String(masterCust.phone).replace(/\D/g, '') : '';
        if (!phone && !masterCust.nama) continue;

        const phoneVariants = [
          masterCust.phone,
          phone,
          '62' + phone,
          '0' + phone,
          '+62' + phone,
        ].filter(Boolean);

        const candidateId = Number(masterCust.dbId || masterCust.id);
        const dbCust = await prisma.pelanggan.findFirst({
          where: {
            OR: [
              ...(candidateId && !isNaN(candidateId) ? [{ id: candidateId }] : []),
              { noTelepon: { in: phoneVariants } },
              { nama: masterCust.nama }
            ]
          }
        });

        if (dbCust) {
          const updateData: any = {
            terakhirFollowUp: new Date(),
          };

          if (u.status === 'lunas') {
            updateData.kondisiAkun = 'sehat';
            updateData.alasanKendala = null;
          } else if (u.status === 'survei') {
            updateData.kondisiAkun = 'butuh_survei';
            updateData.alasanKendala = u.note ? `Survei: ${u.note}` : 'Perlu survei fisik lapangan';
          } else if (u.status === 'salah') {
            updateData.kondisiAkun = 'bermasalah';
            updateData.alasanKendala = u.note ? `Tutup/Pindah: ${u.note}` : 'Rumah tutup / nomor salah / pindah';
          } else if (u.status === 'janji') {
            updateData.kondisiAkun = 'peringatan';
            updateData.alasanKendala = u.note ? `Janji: ${u.note}` : 'Janji bayar';
          } else if (u.status === 'update') {
            updateData.kondisiAkun = 'sehat';
            updateData.alasanKendala = 'Nomor HP telah diperbarui';
          }

          if (u.edit?.phone && u.edit.phone !== dbCust.noTelepon) {
            const cleanNewPhone = u.edit.phone.trim();
            const phoneTaken = await prisma.pelanggan.findUnique({
              where: { noTelepon: cleanNewPhone }
            });
            if (!phoneTaken) {
              updateData.noTelepon = cleanNewPhone;
            }
          }

          if (u.edit?.coords) {
            const parts = u.edit.coords.split(',');
            if (parts.length === 2) {
              const lat = parseFloat(parts[0].trim());
              const lng = parseFloat(parts[1].trim());
              if (!isNaN(lat) && !isNaN(lng)) {
                updateData.latitude = lat;
                updateData.longitude = lng;
              }
            }
          }

          if (u.note && !dbCust.catatan?.includes(u.note)) {
            updateData.catatan = dbCust.catatan
              ? `${dbCust.catatan}; ${u.note}`
              : u.note;
          }

          await prisma.pelanggan.update({
            where: { id: dbCust.id },
            data: updateData,
          });
          dbUpdatedCount++;
        }
      }
    } catch (dbErr: any) {
      console.warn('[followup-sync] Database sync warning:', dbErr?.message);
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Data berhasil disinkronisasi ke server & database UPS HERU',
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
