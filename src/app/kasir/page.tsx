import { headers } from 'next/headers';
import { isReadOnlyDatabasePolicy } from '@/lib/db/policy';
import { redirect } from 'next/navigation';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { POST as recordPayment } from '@/app/api/pembayaran/route';
import { formatRupiah } from '@/lib/utils';
import { hitungRincian } from '@/lib/invoice';
import { calculateFeeSplit } from '@/lib/commission';
import AdminShell from '@/components/AdminShell';
import { CashierWorkspaceClient, type CashierWorkspaceData } from '@/components/kasir/CashierWorkspaceClient';
import type { AdminShellInitialContext } from '@/components/admin/AdminShellContext';

export const dynamic = 'force-dynamic';

async function recordCash(form: FormData) {
  'use server';
  if (isReadOnlyDatabasePolicy()) redirect('/kasir?result=denied');
  const h = new Headers(await headers());
  h.set('content-type', 'application/json');
  const result = await recordPayment(
    new Request('https://localhost/api/pembayaran', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        tagihanId: form.get('tagihanId'),
        pelangganId: form.get('pelangganId'),
        jumlah: form.get('jumlah'),
        metode: 'tunai',
      }),
    })
  );
  redirect(result.ok ? '/kasir?result=pending' : '/kasir?result=denied');
}

export default async function CashierWorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const h = await headers();
  const readOnly = isReadOnlyDatabasePolicy();

  if (readOnly) {
    const result = await withTenantRequest(
      new Request('https://localhost/kasir', { headers: h }),
      'kasir',
      async (tx, context) => {
        if (
          context.role !== 'kasir' ||
          context.isCore ||
          context.estateScope !== 'single_estate' ||
          !context.estateId
        ) {
          return null;
        }
        return tx.tagihan.findMany({
          where: {
            tenantId: context.tenantId,
            deletedAt: null,
            status: { in: ['belum_bayar', 'tunggakan'] },
            pelanggan: {
              is: {
                tenantId: context.tenantId,
                deletedAt: null,
                house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
              },
            },
          },
          select: {
            id: true,
            pelangganId: true,
            jumlah: true,
            denda: true,
            bulan: true,
            tahun: true,
            noInvoice: true,
            pelanggan: { select: { kodePelanggan: true, nama: true } },
            pembayaran: {
              where: { tenantId: context.tenantId, status: { in: ['pending', 'terverifikasi'] } },
              select: { pelangganId: true },
              take: 1,
            },
          },
          orderBy: [{ tahun: 'desc' }, { bulan: 'desc' }, { id: 'asc' }],
          take: 100,
        });
      }
    );
    if (!result.ok || !result.data) redirect('/login?error=akses');
    const query = await searchParams;
    return (
      <main className="mx-auto max-w-4xl space-y-6 p-6">
        <header>
          <h1 className="text-2xl font-bold">Kasir</h1>
          <p>
            Tagihan dalam estate penugasan. Penerimaan tunai menunggu verifikasi Admin Mitra; kasir tidak dapat
            menyetujui pembayarannya sendiri.
          </p>
        </header>
        <p role="status">Mode baca saja. Pencatatan dan verifikasi pembayaran belum diaktifkan.</p>
        <nav aria-label="Navigasi kasir">
          <a className="underline" href="/kasir" aria-current="page">
            Penerimaan kas
          </a>
        </nav>
        {query.result && (
          <p role="status">
            {query.result === 'pending'
              ? 'Pembayaran dicatat dan menunggu verifikasi admin.'
              : 'Pembayaran tidak dicatat. Muat ulang dan periksa status sebelum mencoba kembali.'}
          </p>
        )}
        <section aria-label="Tagihan estate saya" className="space-y-4">
          {result.data.length === 0 && <p>Tidak ada tagihan yang dapat dicatat.</p>}
          {result.data.map((bill) => (
            <article key={bill.id} className="space-y-2 rounded-lg border p-4">
              <h2 className="font-semibold">
                {bill.pelanggan.kodePelanggan} — {bill.pelanggan.nama}
              </h2>
              <p>
                {bill.noInvoice || `${bill.bulan}/${bill.tahun}`} ·{' '}
                {formatRupiah(hitungRincian(bill.jumlah, bill.denda).total)}
              </p>
              {bill.pembayaran.some((p) => p.pelangganId === bill.pelangganId) ? (
                <p>Pembayaran perlu direkonsiliasi oleh admin.</p>
              ) : (
                <p>Penerimaan kas dikunci sampai otorisasi transaksi disetujui.</p>
              )}
            </article>
          ))}
        </section>
      </main>
    );
  }

  // Interactive Cashier Workspace (Demo Mode & Full Writable Mode)
  const fullResult = await withTenantRequest(
    new Request('https://localhost/kasir', { headers: h }),
    'kasir',
    async (tx, context) => {
      if (
        context.role !== 'kasir' ||
        context.isCore ||
        context.estateScope !== 'single_estate' ||
        !context.estateId
      ) {
        return null;
      }

      const [estate, bills, payments] = await Promise.all([
        tx.estate.findFirst({
          where: { id: context.estateId, tenantId: context.tenantId },
          select: { nama: true },
        }),
        tx.tagihan.findMany({
          where: {
            tenantId: context.tenantId,
            deletedAt: null,
            status: { in: ['belum_bayar', 'tunggakan'] },
            pelanggan: {
              is: {
                tenantId: context.tenantId,
                deletedAt: null,
                house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
              },
            },
          },
          select: {
            id: true,
            pelangganId: true,
            jumlah: true,
            denda: true,
            bulan: true,
            tahun: true,
            noInvoice: true,
            status: true,
            pelanggan: { select: { kodePelanggan: true, nama: true, sumberAkuisisi: true } },
            pembayaran: {
              where: { tenantId: context.tenantId, status: { in: ['pending', 'terverifikasi'] } },
              select: { pelangganId: true },
              take: 1,
            },
          },
          orderBy: [{ tahun: 'desc' }, { bulan: 'desc' }, { id: 'asc' }],
          take: 100,
        }),
        tx.pembayaran.findMany({
          where: {
            tenantId: context.tenantId,
            pelanggan: {
              is: {
                tenantId: context.tenantId,
                house: { is: { tenantId: context.tenantId, estateId: context.estateId } },
              },
            },
          },
          select: {
            id: true,
            tanggal: true,
            jumlah: true,
            metode: true,
            status: true,
            pelanggan: { select: { kodePelanggan: true, nama: true, sumberAkuisisi: true, komisiRate: true } },
            tagihan: { select: { noInvoice: true, bulan: true, tahun: true, jumlah: true } },
          },
          orderBy: [{ tanggal: 'desc' }, { id: 'desc' }],
          take: 100,
        }),
      ]);

      const mappedBills = bills.map((b) => {
        const rincian = hitungRincian(b.jumlah, b.denda);
        return {
          id: b.id,
          pelangganId: b.pelangganId,
          noInvoice: b.noInvoice || `${b.bulan}/${b.tahun}`,
          bulan: b.bulan,
          tahun: b.tahun,
          jumlah: b.jumlah,
          denda: rincian.denda,
          total: rincian.total,
          status: b.status,
          hasPendingPayment: b.pembayaran.some((p) => p.pelangganId === b.pelangganId),
          pelanggan: {
            kodePelanggan: b.pelanggan.kodePelanggan,
            nama: b.pelanggan.nama,
            sumberAkuisisi: b.pelanggan.sumberAkuisisi || 'MITRA',
          },
        };
      });

      let verifiedTotal = 0;
      let feeWastepay5 = 0;
      let feeWastepay10 = 0;
      let hakMitraTotal = 0;
      let pendingCount = 0;

      const mappedPayments = payments.map((p) => {
        if (p.status === 'pending') pendingCount++;
        const online = ['duitku', 'qris', 'transfer', 'ewallet', 'virtual_account'].includes(p.metode);
        const split = calculateFeeSplit({
          tarif: p.tagihan?.jumlah ?? p.jumlah,
          sumberAkuisisi: p.pelanggan?.sumberAkuisisi,
          rateOverride: p.pelanggan?.komisiRate,
          isOnlinePoolPayment: online,
        });
        if (p.status === 'terverifikasi') {
          verifiedTotal += p.jumlah;
          if (split.sumberAkuisisi === 'WASTEPAY') feeWastepay10 += split.feeWastePay;
          else feeWastepay5 += split.feeWastePay;
          hakMitraTotal += split.hakBersihMitra;
        }
        return {
          id: p.id,
          tanggal: new Date(p.tanggal).toISOString(),
          jumlah: p.jumlah,
          metode: p.metode,
          status: p.status,
          noInvoice: p.tagihan?.noInvoice || `${p.tagihan?.bulan}/${p.tagihan?.tahun}`,
          kodePelanggan: p.pelanggan?.kodePelanggan || '-',
          namaPelanggan: p.pelanggan?.nama || '-',
          sumberAkuisisi: split.sumberAkuisisi,
          feeRate: split.ratePersen,
          feeWastePay: split.feeWastePay,
          hakMitra: split.hakBersihMitra,
        };
      });

      const data: CashierWorkspaceData = {
        estateName: estate?.nama || 'Estate Penugasan',
        bills: mappedBills,
        payments: mappedPayments,
        summary: {
          unpaidCount: mappedBills.length,
          unpaidTotal: mappedBills.reduce((s, b) => s + b.total, 0),
          pendingCount,
          verifiedTotal,
          feeWastepay5,
          feeWastepay10,
          hakMitraTotal,
        },
      };

      return { context, data };
    }
  );

  if (!fullResult.ok || !fullResult.data) redirect('/login?error=akses');

  const { context, data } = fullResult.data;
  const shellContext: AdminShellInitialContext = {
    initialUser: {
      id: context.user.id,
      email: context.user.email,
      nama: context.user.nama,
      role: context.role,
    },
    isCore: false,
    tenant: context.tenant,
    brandName: context.tenant.branding?.namaMitra || 'WastePay',
    brandTagline: context.tenant.branding?.kota || 'Kasir Estate',
    brandLogo: context.tenant.branding?.logoUrl || '/images/wastepay-indonesia-logo.svg',
  };

  void recordCash; // Keep server action reference clean if needed
  return (
    <AdminShell shellContext={shellContext}>
      <CashierWorkspaceClient data={data} />
    </AdminShell>
  );
}
