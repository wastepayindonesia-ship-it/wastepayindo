import type { Prisma } from '@prisma/client';

export interface DriverScope {
  tenantId: string;
  role: string;
  isCore: boolean;
  estateScope: string;
  estateId?: number | null;
  user: { id: number };
}

/** Service dates are Jakarta civil dates, independent of server timezone. */
export function driverServiceDay(now: Date): { gte: Date; lt: Date } {
  const offset = 7 * 60 * 60 * 1000;
  const date = new Date(now.getTime() + offset);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - offset;
  return { gte: new Date(start), lt: new Date(start + 24 * 60 * 60 * 1000) };
}

/** An assigned scheduled stop is authority; geographic overlap never is. */
export function activeDriverTaskWhere(scope: DriverScope, now = new Date()): Prisma.PengangkutanWhereInput | null {
  if (scope.isCore || scope.role !== 'petugas' || !scope.tenantId ||
      scope.estateScope !== 'single_estate' || !Number.isSafeInteger(scope.estateId) || scope.estateId! <= 0 ||
      !Number.isSafeInteger(scope.user.id) || scope.user.id <= 0) return null;
  const driver = { tenantId: scope.tenantId, userId: scope.user.id, aktif: true, deletedAt: null };
  return {
    tenantId: scope.tenantId,
    deletedAt: null,
    status: 'terjadwal',
    tanggal: driverServiceDay(now),
    petugas: { is: driver },
    pelanggan: { is: {
      tenantId: scope.tenantId, deletedAt: null,
      house: { is: { tenantId: scope.tenantId, estateId: scope.estateId! } },
    } },
    jadwal: { is: {
      tenantId: scope.tenantId, aktif: true,
      rute: { is: { tenantId: scope.tenantId, aktif: true, petugas: { is: driver } } },
    } },
  };
}

export const driverTaskSelect = {
  id: true, status: true, tanggal: true, pelangganId: true,
  pelanggan: { select: { id: true, nama: true, alamat: true, kodePelanggan: true, patokanLokasi: true } },
  // Internal consistency check only; never include schedule identity in the DTO.
  jadwal: { select: { pelangganId: true } },
} satisfies Prisma.PengangkutanSelect;

type DriverTaskRow = Prisma.PengangkutanGetPayload<{ select: typeof driverTaskSelect }>;
export function driverTaskDto(task: DriverTaskRow) {
  if (!task.jadwal || task.jadwal.pelangganId !== task.pelangganId) return null;
  return { id: task.id, status: task.status, tanggal: task.tanggal, pelanggan: task.pelanggan };
}

export async function findActiveDriverTask(
  tx: Prisma.TransactionClient,
  scope: DriverScope,
  target: { id: number } | { kode: string } | { customerId: number },
  now = new Date(),
) {
  const authorized = activeDriverTaskWhere(scope, now);
  if (!authorized) return null;
  const where: Prisma.PengangkutanWhereInput = {
    AND: [authorized, 'id' in target ? { id: target.id } : 'customerId' in target ? { pelangganId: target.customerId } : { pelanggan: { is: { kodePelanggan: target.kode } } }],
  };
  const task = await tx.pengangkutan.findFirst({ where, select: driverTaskSelect, orderBy: { id: 'asc' } });
  return task && driverTaskDto(task) ? { task, where } : null;
}
