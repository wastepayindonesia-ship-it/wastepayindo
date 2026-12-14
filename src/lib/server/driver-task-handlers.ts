import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { withTenantRequest, withTenantRequestContext } from '@/lib/tenant/authorized-request';
import type { TenantRequestContext } from '@/lib/tenant/types';
import { logAudit } from '@/lib/audit';
import { activeDriverTaskWhere, driverTaskDto, driverTaskSelect, findActiveDriverTask } from './driver-assignment';

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
function response(status: number, data: unknown) { return NextResponse.json(data, { status, headers: HEADERS }); }

export async function handleDriverTaskGet(request: Request) {
  try {
    const code = new URL(request.url).searchParams.get('kode')?.trim().toUpperCase();
    if (code !== undefined && (!code || code.length > 80)) return response(400, { error: 'Kode pelanggan tidak valid' });
    const result = await withTenantRequest(request, 'petugas', async (tx, context) => {
      const where = activeDriverTaskWhere(context);
      if (!where) return { status: 403, data: { error: 'Scope assignment petugas wajib tersedia' } };
      if (code) {
        const found = await findActiveDriverTask(tx, context, { kode: code });
        return found ? { status: 200, data: driverTaskDto(found.task) } : { status: 404, data: { error: 'Tugas aktif tidak ditemukan' } };
      }
      const rows = await tx.pengangkutan.findMany({ where, select: driverTaskSelect, orderBy: { id: 'asc' }, take: 100 });
      return { status: 200, data: rows.map(driverTaskDto).filter((task) => task !== null) };
    });
    return result.ok ? response(result.data.status, result.data.data) : result.response;
  } catch { return response(500, { error: 'Gagal membaca tugas' }); }
}

async function readReport(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function handleDriverTaskReport(request: Request, id?: number, authorizedContext?: TenantRequestContext) {
  try {
    const body = await readReport(request);
    if (!body || Object.keys(body).some((key) => !['kodePelanggan', 'status', 'catatan'].includes(key)) ||
        !['diambil', 'tidak_diangkut', 'kosong'].includes(String(body.status)) ||
        (body.catatan !== undefined && (typeof body.catatan !== 'string' || body.catatan.length > 2000))) {
      return response(400, { error: 'Laporan tidak valid; assignment dan media tidak dapat diubah melalui laporan' });
    }
    const code = typeof body.kodePelanggan === 'string' ? body.kodePelanggan.trim().toUpperCase() : '';
    if (id === undefined && (!code || code.length > 80)) return response(400, { error: 'Kode pelanggan wajib tersedia' });
    if (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) return response(404, { error: 'Tugas tidak ditemukan' });
    const work = async (tx: Prisma.TransactionClient, context: TenantRequestContext) => {
      if (!activeDriverTaskWhere(context)) return { status: 403, data: { error: 'Scope assignment petugas wajib tersedia' } };
      const found = await findActiveDriverTask(tx, context, id === undefined ? { kode: code } : { id });
      if (!found) return { status: 404, data: { error: 'Tugas aktif tidak ditemukan' } };
      // Lock task + assignment parents before rechecking; reassignment/deactivation
      // must not race a completed task report. No raw client-supplied SQL or scope.
      await tx.$queryRaw`
        SELECT p.id FROM "Pengangkutan" p
        JOIN "Jadwal" j ON j.id=p."jadwalId"
        JOIN "Rute" r ON r.id=j."ruteId"
        JOIN "Petugas" d ON d.id=p."petugasId"
        JOIN "Pelanggan" c ON c.id=p."pelangganId"
        JOIN "House" h ON h.id=c."houseId"
        WHERE p.id=${found.task.id} AND p."tenantId"=${context.tenantId}
        FOR UPDATE OF p FOR SHARE OF j,r,d,c,h`;
      const current = await findActiveDriverTask(tx, context, { id: found.task.id });
      if (!current) return { status: 404, data: { error: 'Tugas aktif tidak ditemukan' } };
      const updated = await tx.pengangkutan.updateMany({
        where: { AND: [current.where, { id: current.task.id }] },
        data: { status: String(body.status), catatan: typeof body.catatan === 'string' ? body.catatan : null },
      });
      if (updated.count !== 1) return { status: 409, data: { error: 'Assignment telah berubah' } };
      await logAudit('update', 'Pengangkutan', current.task.id, { status: 'terjadwal' }, { status: body.status }, {
        tx, actorId: context.user.id, tenantId: context.tenantId,
      });
      return { status: 200, data: { id: current.task.id, status: body.status } };
    };
    const result = authorizedContext
      ? await withTenantRequestContext(request, authorizedContext, work)
      : await withTenantRequest(request, 'petugas', work);
    return result.ok ? response(result.data.status, result.data.data) : result.response;
  } catch { return response(500, { error: 'Gagal menyimpan laporan' }); }
}
