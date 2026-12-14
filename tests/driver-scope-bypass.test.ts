/**
 * Phase 7B Replacement Acceptance Suite for missing package.json test:mt-admin entry.
 * Authored strictly against current driver-assignment security boundaries
 * (original file never existed in git history).
 */
import { describe, expect, it, vi } from 'vitest';
import {
  activeDriverTaskWhere,
  driverServiceDay,
  driverTaskDto,
  driverTaskSelect,
  findActiveDriverTask,
  type DriverScope,
} from '../src/lib/server/driver-assignment';

describe('MT-ADMIN driver-scope-bypass defenses', () => {
  const validDriverScope: DriverScope = {
    tenantId: 'tenant-a',
    role: 'petugas',
    isCore: false,
    estateScope: 'single_estate',
    estateId: 12,
    user: { id: 7 },
  };

  it('denies task query generation for non-petugas, core, unscoped estate, or invalid user IDs', () => {
    expect(activeDriverTaskWhere({ ...validDriverScope, isCore: true })).toBeNull();
    expect(activeDriverTaskWhere({ ...validDriverScope, role: 'admin' })).toBeNull();
    expect(activeDriverTaskWhere({ ...validDriverScope, role: 'kasir' })).toBeNull();
    expect(activeDriverTaskWhere({ ...validDriverScope, tenantId: '' })).toBeNull();
    expect(activeDriverTaskWhere({ ...validDriverScope, estateScope: 'all_estates' })).toBeNull();
    expect(activeDriverTaskWhere({ ...validDriverScope, estateId: null })).toBeNull();
    expect(activeDriverTaskWhere({ ...validDriverScope, estateId: 0 })).toBeNull();
    expect(activeDriverTaskWhere({ ...validDriverScope, user: { id: 0 } })).toBeNull();
  });

  it('binds query strictly to Asia/Jakarta service day, estate, active route/schedule, and excludes sensitive phone fields', () => {
    const fixedNow = new Date('2026-12-14T16:30:00Z'); // 23:30 WIB on 2026-12-14
    const day = driverServiceDay(fixedNow);
    const where = activeDriverTaskWhere(validDriverScope, fixedNow);
    expect(where).not.toBeNull();
    expect(where?.tenantId).toBe('tenant-a');
    expect(where?.status).toBe('terjadwal');
    expect(where?.deletedAt).toBeNull();
    expect(where?.tanggal).toEqual(day);
    expect(where?.pelanggan).toMatchObject({
      is: { tenantId: 'tenant-a', deletedAt: null, house: { is: { tenantId: 'tenant-a', estateId: 12 } } },
    });
    expect(where?.jadwal).toMatchObject({
      is: { tenantId: 'tenant-a', aktif: true, rute: { is: { tenantId: 'tenant-a', aktif: true } } },
    });

    // Strict minimum DTO projection never selects phone numbers or exposes jadwal IDs
    const pelSelect = driverTaskSelect.pelanggan.select as Record<string, boolean>;
    expect(pelSelect.noTelepon).toBeUndefined();
    expect(pelSelect.nama).toBe(true);
    expect(pelSelect.alamat).toBe(true);
  });

  it('rejects mismatched jadwal.pelangganId and strips internal jadwal relation from DTO', async () => {
    const validRow = {
      id: 500,
      status: 'terjadwal',
      tanggal: new Date('2026-12-14T02:00:00Z'),
      pelangganId: 100,
      pelanggan: { id: 100, nama: 'Warga A', alamat: 'Blok A1', kodePelanggan: 'KA-1', patokanLokasi: null },
      jadwal: { pelangganId: 100 },
    };
    const mismatchRow = { ...validRow, jadwal: { pelangganId: 999 } };

    expect(driverTaskDto(mismatchRow as never)).toBeNull();
    const dto = driverTaskDto(validRow as never);
    expect(dto).toEqual({
      id: 500,
      status: 'terjadwal',
      tanggal: validRow.tanggal,
      pelanggan: validRow.pelanggan,
    });
    expect('jadwal' in (dto as Record<string, unknown>)).toBe(false);

    const tx = { pengangkutan: { findFirst: vi.fn().mockResolvedValueOnce(mismatchRow).mockResolvedValueOnce(validRow) } };
    expect(await findActiveDriverTask(tx as never, validDriverScope, { id: 500 })).toBeNull();
    expect(await findActiveDriverTask(tx as never, validDriverScope, { id: 500 })).not.toBeNull();
  });
});
