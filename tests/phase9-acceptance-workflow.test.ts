import { randomBytes, scryptSync } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as authLoginPost } from '../src/app/api/auth/login/route';
import { POST as pelangganPost, GET as pelangganGet } from '../src/app/api/pelanggan/route';
import { POST as unitPost, GET as unitGet } from '../src/app/api/perumahan/[id]/unit/route';
import { POST as tagihanGenPost } from '../src/app/api/tagihan/generate/route';
import { POST as pembayaranPost } from '../src/app/api/pembayaran/route';
import { PUT as pembayaranVerifyPut } from '../src/app/api/pembayaran/[id]/route';
import { GET as subscriptionsReportsGet } from '../src/app/api/core/subscriptions/reports/route';
import { GET as ruteGet } from '../src/app/api/rute/route';
import { POST as operasionalPost } from '../src/app/api/operasional/tugas/route';
import { POST as absensiPost } from '../src/app/api/absensi/route';
import { POST as portalPost, GET as portalGet } from '../src/app/api/portal/tagihan/route';
import { handleDriverTaskReport } from '../src/lib/server/driver-task-handlers';
import { DEMO_ROLES } from '../src/lib/demo/config';
import { __resetDbClients, runtimePrisma } from '../src/lib/db/clients';
import { resetSyntheticDemoDb } from '../src/lib/demo/synthetic-prisma';
import { COOKIE_NAME } from '../src/lib/secret';
import { proxy } from '../src/proxy';

const secret = randomBytes(32).toString('hex');
const passwords = Object.fromEntries(DEMO_ROLES.map((role) => [role, randomBytes(24).toString('base64url')]));
let hashes: string;
const origin = 'https://wastepay-demo.vercel.app';

function stubDemoEnv() {
  for (const [k, v] of Object.entries({
    VERCEL: '1',
    VERCEL_ENV: 'production',
    NODE_ENV: 'production',
    VERCEL_URL: 'wastepay-demo.vercel.app',
    WASTEPAY_APP_MODE: 'demo',
    WASTEPAY_DEMO_ORIGIN: origin,
    WASTEPAY_DEPLOYMENT_MODE: 'audit',
    NEXT_PUBLIC_APPLICATION_LOCKED: 'true',
    WASTEPAY_DEMO_SESSION_SECRET: secret,
    WASTEPAY_DEMO_PASSWORD_HASHES: hashes,
  })) {
    vi.stubEnv(k, v);
  }
}

function makeReq(path: string, opts: { method?: string; body?: unknown; cookie?: string } = {}) {
  const method = opts.method ?? 'GET';
  return new NextRequest(origin + path, {
    method,
    headers: {
      host: 'wastepay-demo.vercel.app',
      ...(method !== 'GET' ? { origin, 'content-type': 'application/json' } : {}),
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
}

async function loginAs(role: (typeof DEMO_ROLES)[number]) {
  const res = await authLoginPost(
    makeReq('/api/auth/login', {
      method: 'POST',
      body: { email: `demo.${role}`, password: passwords[role] },
    })
  );
  expect(res.status).toBe(200);
  const data = await res.json();
  return `${COOKIE_NAME}=${data.token}`;
}

beforeAll(() => {
  hashes = JSON.stringify(
    Object.fromEntries(
      DEMO_ROLES.map((role) => {
        const salt = randomBytes(16);
        const hash = scryptSync(passwords[role], salt, 32, { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 * 1024 });
        return [role, { salt: salt.toString('hex'), hash: hash.toString('hex') }];
      })
    )
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  __resetDbClients();
  resetSyntheticDemoDb();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe('Phase 9 End-to-End Synthetic Business Workflow & Tenant Isolation', () => {
  it('completes the full 10-step WastePay lifecycle across all 6 roles with 5%/10% commission and tenant isolation', async () => {
    stubDemoEnv();

    const superCookie = await loginAs('superadmin');
    const adminCookie = await loginAs('admin');
    const opCookie = await loginAs('operasional');
    const kasirCookie = await loginAs('kasir');
    const driverCookie = await loginAs('petugas');
    const portalCookie = await loginAs('pelanggan');

    // Step 1: Customer registration (Admin registers a new MITRA customer; existing customer #1 is WASTEPAY 10%)
    const regRes = await pelangganPost(
      makeReq('/api/pelanggan', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          nama: 'Warga Uji Phase 9',
          noTelepon: '02199990099',
          kodePelanggan: 'KAL-099',
          alamat: 'Jl. Simulasi Blok Z No. 99',
          kelurahanId: 1,
          paketId: 1,
          status: 'aktif',
        },
      })
    );
    expect(regRes.status).toBe(201);
    const createdCustomer = await regRes.json();
    expect(createdCustomer.kodePelanggan).toBe('KAL-099');
    expect(createdCustomer.sumberAkuisisi).toBe('MITRA');
    expect(createdCustomer.komisiRate).toBe(5);

    // Step 2: Estate assignment (create unit in Estate 1, verify Estate 4 belongs to another tenant -> 403)
    const unitCreateRes = await unitPost(
      makeReq('/api/perumahan/1/unit', {
        method: 'POST',
        cookie: adminCookie,
        body: { kode: 'Z9-99', alamat: 'Blok Z9 No. 99', status: 'aktif' },
      }),
      { params: Promise.resolve({ id: '1' }) }
    );
    expect(unitCreateRes.status).toBe(201);
    const createdUnit = await unitCreateRes.json();
    expect(createdUnit.kode).toBe('Z9-99');

    const crossTenantEstateRes = await unitGet(
      makeReq('/api/perumahan/4/unit', { cookie: adminCookie }),
      { params: Promise.resolve({ id: '4' }) }
    );
    expect(crossTenantEstateRes.status).toBe(403);

    // Step 3: Invoice generation (preview + create for future synthetic period 11/2027)
    const genPreviewRes = await tagihanGenPost(
      makeReq('/api/tagihan/generate', {
        method: 'POST',
        cookie: adminCookie,
        body: { bulan: 11, tahun: 2027, preview: true },
      })
    );
    expect(genPreviewRes.status).toBe(200);
    const previewJson = await genPreviewRes.json();
    expect(previewJson.total).toBeGreaterThan(0);

    const genCreateRes = await tagihanGenPost(
      makeReq('/api/tagihan/generate', {
        method: 'POST',
        cookie: adminCookie,
        body: { bulan: 11, tahun: 2027, skipWa: true },
      })
    );
    expect(genCreateRes.status).toBe(200);
    const genJson = await genCreateRes.json();
    expect(genJson.created).toBeGreaterThan(0);

    const generatedForNewCustomer = await runtimePrisma.tagihan.findFirst({
      where: { pelangganId: createdCustomer.id, bulan: 11, tahun: 2027 },
    });
    if (!generatedForNewCustomer) throw new Error('Expected generated invoice for new customer');
    expect(generatedForNewCustomer.status).toBe('belum_bayar');

    // Step 4a: Simulated payment (Customer Portal QRIS simulation for MITRA 5% customer #1)
    const cust1OpenBill = await runtimePrisma.tagihan.findFirst({
      where: { pelangganId: 1, status: { in: ['belum_bayar', 'tunggakan'] }, deletedAt: null },
    });
    if (!cust1OpenBill) throw new Error('Expected open bill for customer #1');
    const portalPayRes = await portalPost(
      makeReq('/api/portal/tagihan', {
        method: 'POST',
        cookie: portalCookie,
        body: { action: 'pay_demo', tagihanId: cust1OpenBill.id },
      })
    );
    expect(portalPayRes.status).toBe(200);

    // Step 4b: Simulated payment (Kasir records pending cash payment for WASTEPAY 10% customer #2 in Estate 1)
    const cust2 = await runtimePrisma.pelanggan.findFirst({
      where: { id: 2 },
      select: { id: true, sumberAkuisisi: true, komisiRate: true },
    });
    expect(cust2?.sumberAkuisisi).toBe('WASTEPAY');
    const cust2Bill = await runtimePrisma.tagihan.findFirst({
      where: { pelangganId: 2, bulan: 11, tahun: 2027 },
    });
    if (!cust2Bill) throw new Error('Expected generated bill for customer #2');

    const kasirPayRes = await pembayaranPost(
      makeReq('/api/pembayaran', {
        method: 'POST',
        cookie: kasirCookie,
        body: {
          tagihanId: cust2Bill.id,
          pelangganId: 2,
          jumlah: cust2Bill.jumlah,
          metode: 'tunai',
          catatan: 'Setoran tunai uji phase 9',
        },
      })
    );
    expect(kasirPayRes.status).toBe(201);
    const kasirPayJson = await kasirPayRes.json();
    expect(kasirPayJson.status).toBe('pending');

    // Kasir cannot self-approve payment at proxy boundary
    const kasirSelfApproveProxy = await proxy(
      makeReq(`/api/pembayaran/${kasirPayJson.id}`, {
        method: 'PUT',
        cookie: kasirCookie,
        body: { status: 'terverifikasi' },
      })
    );
    expect(kasirSelfApproveProxy.status).toBe(403);

    // Step 5: Verification (Admin Mitra approves Kasir's pending payment)
    const verifyRes = await pembayaranVerifyPut(
      makeReq(`/api/pembayaran/${kasirPayJson.id}`, {
        method: 'PUT',
        cookie: adminCookie,
        body: { status: 'terverifikasi', catatan: 'Diverifikasi Admin Mitra' },
      }),
      { params: Promise.resolve({ id: String(kasirPayJson.id) }) }
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.status).toBe('terverifikasi');

    // Step 6: Commission calculation (verify 10% WASTEPAY DEBIT_CASH_COMMISSION & 5% MITRA CREDIT_PAYMENT in TenantLedger)
    const ledgersAfter = await runtimePrisma.tenantLedger.findMany({
      where: { tenantId: 'tenant-pilot-upsheru' },
      orderBy: { id: 'desc' },
      take: 5,
    });
    const kasirLedger = ledgersAfter.find((l: any) => l.pembayaranId === kasirPayJson.id);
    if (!kasirLedger) throw new Error('Expected kasir ledger entry');
    expect(kasirLedger.komisiPersen).toBe(10);
    expect(kasirLedger.tipe).toBe('DEBIT_CASH_COMMISSION');
    expect(kasirLedger.feePlatform).toBe(Math.round(cust2Bill.jumlah * 0.1));

    const portalPayment = await runtimePrisma.pembayaran.findFirst({
      where: { tagihanId: cust1OpenBill.id },
      orderBy: { id: 'desc' },
    });
    if (!portalPayment) throw new Error('Expected portal payment');
    const portalLedger = ledgersAfter.find((l: any) => l.pembayaranId === portalPayment.id);
    if (!portalLedger) throw new Error('Expected portal ledger entry');
    expect(portalLedger.komisiPersen).toBe(5);
    expect(portalLedger.tipe).toBe('CREDIT_PAYMENT');
    expect(portalLedger.feePlatform).toBe(Math.round(cust1OpenBill.jumlah * 0.05));

    // Step 7: Partner settlement reporting (Superadmin checks TenantPayout & escrow summary)
    const reportRes = await subscriptionsReportsGet(
      makeReq('/api/core/subscriptions/reports', { cookie: superCookie })
    );
    expect(reportRes.status).toBe(200);
    const reportJson = await reportRes.json();
    const pilotReport = (reportJson.reports || []).find((r: any) => r.tenantId === 'tenant-pilot-upsheru');
    expect(pilotReport).toBeDefined();
    expect(pilotReport.payoutPaid).toBe(450000);
    expect(pilotReport.commissionO2w).toBeGreaterThan(0);

    // Step 8: Route listing & assignment (Admin views routes; Operasional assigns driver to Estate 1 task)
    const routeRes = await ruteGet(makeReq('/api/rute', { cookie: adminCookie }));
    expect(routeRes.status).toBe(200);
    const routes = await routeRes.json();
    expect(routes.length).toBeGreaterThan(0);

    const taskForCust1 = await runtimePrisma.pengangkutan.findFirst({
      where: { pelangganId: 1, deletedAt: null },
    });
    if (!taskForCust1) throw new Error('Expected pickup task for customer #1');
    const assignRes = await operasionalPost(
      makeReq('/api/operasional/tugas', {
        method: 'POST',
        cookie: opCookie,
        body: { action: 'assign_driver', taskId: taskForCust1.id, petugasId: 1 },
      })
    );
    expect(assignRes.status).toBe(200);

    // Step 9: Pickup completion (Driver completes shift attendance and finishes pickup for KAL-001)
    const absensiRes = await absensiPost(
      makeReq('/api/absensi', {
        method: 'POST',
        cookie: driverCookie,
        body: { action: 'selesai', latitude: -6.4321, longitude: 106.8352 },
      })
    );
    expect([200, 201]).toContain(absensiRes.status);

    const pickupRes = await handleDriverTaskReport(
      makeReq('/api/pengangkutan/lapor', {
        method: 'POST',
        cookie: driverCookie,
        body: { kodePelanggan: 'KAL-001', status: 'diambil', catatan: 'Selesai diangkut uji Phase 9' },
      })
    );
    expect(pickupRes.status).toBe(200);

    // Step 10: Customer portal update & complaint loop
    const portalBillsRes = await portalGet(makeReq('/api/portal/tagihan', { cookie: portalCookie }));
    expect(portalBillsRes.status).toBe(200);
    const portalBills = await portalBillsRes.json();
    const paidInPortal = portalBills.find((b: any) => b.id === cust1OpenBill.id);
    expect(paidInPortal?.status).toBe('lunas');

    const complaintCreateRes = await portalPost(
      makeReq('/api/portal/tagihan', {
        method: 'POST',
        cookie: portalCookie,
        body: { action: 'create_complaint', jenis: 'lainnya', deskripsi: 'Permintaan verifikasi uji Phase 9' },
      })
    );
    expect(complaintCreateRes.status).toBe(201);

    const newComplaint = await runtimePrisma.komplain.findFirst({
      where: { pelangganId: 1 },
      orderBy: { id: 'desc' },
    });
    if (!newComplaint) throw new Error('Expected newly created complaint');
    const resolveRes = await operasionalPost(
      makeReq('/api/operasional/tugas', {
        method: 'POST',
        cookie: opCookie,
        body: {
          action: 'resolve_complaint',
          complaintId: newComplaint.id,
          tanggapan: 'Ditangani tim operasional Phase 9',
        },
      })
    );
    expect(resolveRes.status).toBe(200);
    const updatedComplaint = await runtimePrisma.komplain.findUnique({ where: { id: newComplaint.id } });
    if (!updatedComplaint) throw new Error('Expected updated complaint');
    expect(updatedComplaint.status).toBe('selesai');

    // Cross-tenant write & query-spoof isolation checks
    const spoofCustomerGet = await pelangganGet(
      makeReq('/api/pelanggan?tenantId=tenant-demo-sawangan', { cookie: adminCookie })
    );
    expect(spoofCustomerGet.status).toBe(200);
    const spoofList = await spoofCustomerGet.json();
    const rows = Array.isArray(spoofList) ? spoofList : spoofList.data || [];
    expect(rows.some((r: any) => String(r.kodePelanggan).startsWith('SWG-'))).toBe(false);

    const spoofCustomerPost = await pelangganPost(
      makeReq('/api/pelanggan', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          tenantId: 'tenant-demo-sawangan',
          nama: 'Cross Tenant Probe',
          noTelepon: '02199990088',
          alamat: 'Jl. Sawangan',
          kelurahanId: 1,
        },
      })
    );
    expect(spoofCustomerPost.status).toBe(403);
  });
});
