import { beforeEach, describe, expect, it, vi } from 'vitest';
import { activeDriverTaskWhere, driverServiceDay, driverTaskDto, findActiveDriverTask, type DriverScope } from '../src/lib/server/driver-assignment';

const scope: DriverScope = { tenantId: 'synthetic-a', role: 'petugas', isCore: false, estateScope: 'single_estate', estateId: 11, user: { id: 7 } };
const row = { id: 1, status: 'terjadwal', tanggal: new Date(), pelangganId: 9, jadwal: { pelangganId: 9 }, pelanggan: { id: 9, nama: 'Synthetic', alamat: 'Synthetic stop', kodePelanggan: 'A-1', patokanLokasi: null } };

describe('active driver assignment scope', () => {
  it.each([
    { role: 'admin' }, { role: 'superadmin' }, { role: 'pelanggan' }, { isCore: true },
    { tenantId: '' }, { estateScope: 'tenant_all' }, { estateScope: 'deny' },
    { estateId: null }, { estateId: 0 }, { estateId: -1 }, { estateId: NaN }, { user: { id: 0 } },
  ])('denies invalid scope %j', (patch) => {
    expect(activeDriverTaskWhere({ ...scope, ...patch })).toBeNull();
  });
  it('uses Jakarta civil midnight, including the UTC date boundary', () => {
    expect(driverServiceDay(new Date('2026-01-01T18:00:00Z'))).toEqual({
      gte: new Date('2026-01-01T17:00:00Z'), lt: new Date('2026-01-02T17:00:00Z'),
    });
  });
  it('binds task, assignee, schedule, route, tenant and estate', () => {
    expect(activeDriverTaskWhere(scope)).toMatchObject({
      tenantId: 'synthetic-a', deletedAt: null, status: 'terjadwal',
      petugas: { is: { userId: 7, tenantId: 'synthetic-a', aktif: true, deletedAt: null } },
      pelanggan: { is: { tenantId: 'synthetic-a', house: { is: { estateId: 11, tenantId: 'synthetic-a' } } } },
      jadwal: { is: { tenantId: 'synthetic-a', aktif: true, rute: { is: { tenantId: 'synthetic-a', aktif: true, petugas: { is: { userId: 7 } } } } } },
    });
  });
  it('does not authorize inconsistent schedule/customer parents or expose internal schedule data', () => {
    expect(driverTaskDto({ ...row, jadwal: { pelangganId: 22 } })).toBeNull();
    expect(driverTaskDto(row)).not.toHaveProperty('jadwal');
    expect(driverTaskDto(row)).not.toHaveProperty('pelangganId');
  });
  it('does not query without scope and filters direct IDs/codes through the same predicate', async () => {
    const tx = { pengangkutan: { findFirst: vi.fn().mockResolvedValue(row) } };
    expect(await findActiveDriverTask(tx as never, { ...scope, estateId: null }, { id: 1 })).toBeNull();
    expect(tx.pengangkutan.findFirst).not.toHaveBeenCalled();
    await findActiveDriverTask(tx as never, scope, { kode: 'A-1' });
    expect(tx.pengangkutan.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { AND: [expect.objectContaining({ tenantId: 'synthetic-a' }), { pelanggan: { is: { kodePelanggan: 'A-1' } } }] } }));
  });
});

const mocks = vi.hoisted(() => ({ context: {} as Record<string, unknown>, tx: { pengangkutan: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() }, $queryRaw: vi.fn() }, audit: vi.fn() }));
vi.mock('../src/lib/tenant/authorized-request', () => ({
  withTenantRequest: vi.fn(async (_request, _role, work) => ({ ok: true, data: await work(mocks.tx, mocks.context) })),
  withTenantRequestContext: vi.fn(async (_request, context, work) => ({ ok: true, data: await work(mocks.tx, context) })),
}));
vi.mock('../src/lib/audit', () => ({ logAudit: mocks.audit }));
import { GET, POST } from '../src/app/api/pengangkutan/lapor/route';

function request(body: unknown) { return new Request('https://synthetic.invalid/api/pengangkutan/lapor', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }

beforeEach(() => {
  vi.clearAllMocks();
  mocks.context = { ...scope };
  mocks.tx.pengangkutan.findFirst.mockResolvedValue(row);
  mocks.tx.pengangkutan.findMany.mockResolvedValue([row]);
  mocks.tx.pengangkutan.updateMany.mockResolvedValue({ count: 1 });
  mocks.tx.$queryRaw.mockResolvedValue([{ id: 1 }]);
});

describe('real driver report handlers with synthetic transaction double', () => {
  it('returns task minimum DTO and no-store', async () => {
    const res = await GET(new Request('https://synthetic.invalid/api/pengangkutan/lapor?kode=A-1'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual(JSON.parse(JSON.stringify(driverTaskDto(row))));
  });
  it('denies missing estate before accessing task rows', async () => {
    mocks.context.estateId = null;
    expect((await GET(new Request('https://synthetic.invalid/api/pengangkutan/lapor?kode=A-1'))).status).toBe(403);
    expect(mocks.tx.pengangkutan.findFirst).not.toHaveBeenCalled();
  });
  it.each(['tenantId', 'petugasId', 'jadwalId', 'pelangganId', 'tanggal', 'fotoBukti', 'kendaraanId'])('rejects attempted mutation of %s without writes', async (key) => {
    expect((await POST(request({ kodePelanggan: 'A-1', status: 'diambil', [key]: 'forged' }))).status).toBe(400);
    expect(mocks.tx.pengangkutan.updateMany).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it('denies foreign, completed or unassigned tasks with no mutations', async () => {
    mocks.tx.pengangkutan.findFirst.mockResolvedValue(null);
    expect((await POST(request({ kodePelanggan: 'B-1', status: 'diambil' }))).status).toBe(404);
    expect(mocks.tx.pengangkutan.updateMany).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it('rechecks after locking and rejects reassignment before write', async () => {
    mocks.tx.pengangkutan.findFirst.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
    expect((await POST(request({ kodePelanggan: 'A-1', status: 'diambil' }))).status).toBe(404);
    expect(mocks.tx.pengangkutan.updateMany).not.toHaveBeenCalled();
  });
  it('cannot claim success when conditional write loses authorization', async () => {
    mocks.tx.pengangkutan.updateMany.mockResolvedValue({ count: 0 });
    expect((await POST(request({ kodePelanggan: 'A-1', status: 'diambil' }))).status).toBe(409);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it('records a terminal status only, with scoped audit', async () => {
    const res = await POST(request({ kodePelanggan: 'A-1', status: 'diambil', catatan: 'Synthetic' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 1, status: 'diambil' });
    expect(mocks.tx.pengangkutan.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'diambil', catatan: 'Synthetic' } }));
    expect(mocks.audit).toHaveBeenCalledWith('update', 'Pengangkutan', 1, { status: 'terjadwal' }, { status: 'diambil' }, { tx: mocks.tx, actorId: 7, tenantId: 'synthetic-a' });
  });
  it('fails closed when audit fails', async () => {
    mocks.audit.mockRejectedValueOnce(new Error('synthetic audit error'));
    expect((await POST(request({ kodePelanggan: 'A-1', status: 'diambil' }))).status).toBe(500);
  });
});
