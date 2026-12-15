import { NextResponse } from 'next/server';
import { loadOperationalTasks } from '@/lib/server/principal-workspaces';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { isReadOnlyDatabasePolicy } from '@/lib/db/policy';
import { configuredAppMode } from '@/lib/demo/config';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const result = await loadOperationalTasks(request);
    if (!result.ok) return result.response;
    return NextResponse.json(result.data.allowed ? result.data.rows : { error: 'Scope operasional ditolak' }, {
      status: result.data.allowed ? 200 : 403,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return NextResponse.json(
      { error: 'Tugas tidak tersedia' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
}

export async function POST(request: Request) {
  if (isReadOnlyDatabasePolicy() && configuredAppMode() !== 'demo') {
    return NextResponse.json({ error: 'Operasi tulis dinonaktifkan dalam mode baca saja.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid' }, { status: 400 });
  }

  const result = await withTenantRequest(request, 'operasional', async (tx, context) => {
    if (context.isCore || context.estateScope !== 'single_estate' || !context.estateId) {
      return { status: 403, data: { error: 'Scope operasional ditolak' } };
    }

    const action = String(body.action || '');
    if (action === 'update_status') {
      const taskId = Number(body.taskId);
      const status = String(body.status || '');
      if (!Number.isSafeInteger(taskId) || !['terjadwal', 'diambil', 'kosong', 'tidak_diangkut'].includes(status)) {
        return { status: 400, data: { error: 'Status pengangkutan tidak valid' } };
      }
      const existing = await tx.pengangkutan.findFirst({
        where: {
          id: taskId,
          tenantId: context.tenantId,
          deletedAt: null,
          pelanggan: {
            is: {
              tenantId: context.tenantId,
              deletedAt: null,
              house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
            },
          },
        },
        select: { id: true },
      });
      if (!existing) return { status: 404, data: { error: 'Kartu kontrol tidak ditemukan pada estate Anda' } };
      await tx.pengangkutan.update({
        where: { id: existing.id },
        data: {
          status,
          ...(typeof body.berat === 'number' && Number.isFinite(body.berat) ? { berat: body.berat } : {}),
        },
      });
      return { status: 200, data: { ok: true } };
    }

    if (action === 'assign_driver') {
      const taskId = Number(body.taskId);
      const petugasId = Number(body.petugasId);
      if (!Number.isSafeInteger(taskId) || !Number.isSafeInteger(petugasId)) {
        return { status: 400, data: { error: 'Parameter penugasan tidak valid' } };
      }
      const [task, driver] = await Promise.all([
        tx.pengangkutan.findFirst({
          where: {
            id: taskId,
            tenantId: context.tenantId,
            deletedAt: null,
            pelanggan: {
              is: {
                tenantId: context.tenantId,
                deletedAt: null,
                house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
              },
            },
          },
          select: { id: true },
        }),
        tx.petugas.findFirst({
          where: { id: petugasId, tenantId: context.tenantId, deletedAt: null, aktif: true },
          select: { id: true },
        }),
      ]);
      if (!task || !driver) return { status: 404, data: { error: 'Tugas atau petugas tidak ditemukan' } };
      await tx.pengangkutan.update({ where: { id: task.id }, data: { petugasId: driver.id } });
      return { status: 200, data: { ok: true } };
    }

    if (action === 'resolve_complaint') {
      const complaintId = Number(body.complaintId);
      const tanggapan = typeof body.tanggapan === 'string' ? body.tanggapan.trim().slice(0, 500) : '';
      if (!Number.isSafeInteger(complaintId)) {
        return { status: 400, data: { error: 'ID komplain tidak valid' } };
      }
      const existing = await tx.komplain.findFirst({
        where: {
          id: complaintId,
          tenantId: context.tenantId,
          pelanggan: {
            is: {
              tenantId: context.tenantId,
              deletedAt: null,
              house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
            },
          },
        },
        select: { id: true },
      });
      if (!existing) return { status: 404, data: { error: 'Komplain tidak ditemukan pada estate Anda' } };
      await tx.komplain.update({
        where: { id: existing.id },
        data: { status: 'selesai', tanggapan: tanggapan || 'Ditindaklanjuti oleh Operasional', resolvedById: context.user.id },
      });
      return { status: 200, data: { ok: true } };
    }

    return { status: 400, data: { error: 'Aksi operasional tidak dikenali' } };
  });

  if (!result.ok) return result.response;
  return NextResponse.json(result.data.data, {
    status: result.data.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
