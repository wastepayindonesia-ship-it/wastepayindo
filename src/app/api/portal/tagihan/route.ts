import { NextResponse } from 'next/server';
import { loadPortalBills } from '@/lib/server/principal-workspaces';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { isReadOnlyDatabasePolicy } from '@/lib/db/policy';
import { configuredAppMode } from '@/lib/demo/config';
import { hitungRincian } from '@/lib/invoice';
import { recordCommissionLedgerTx } from '@/lib/commission';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const result = await loadPortalBills(request);
    if (!result.ok) return result.response;
    return NextResponse.json(result.data.allowed ? result.data.rows : { error: 'Akses pelanggan ditolak' }, {
      status: result.data.allowed ? 200 : 403,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return NextResponse.json(
      { error: 'Tagihan tidak tersedia' },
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

  const result = await withTenantRequest(request, 'pelanggan', async (tx, context) => {
    const customerId = context.user.customerId;
    if (
      context.isCore ||
      context.role !== 'pelanggan' ||
      !Number.isSafeInteger(customerId) ||
      customerId! <= 0
    ) {
      return { status: 403, data: { error: 'Akses pelanggan ditolak' } };
    }

    const customer = await tx.pelanggan.findFirst({
      where: { id: customerId!, tenantId: context.tenantId, deletedAt: null },
      select: { id: true, nama: true, noTelepon: true, alamat: true, sumberAkuisisi: true, komisiRate: true },
    });
    if (!customer) return { status: 404, data: { error: 'Pelanggan tidak ditemukan' } };

    const action = String(body.action || '');
    if (action === 'pay_demo') {
      if (configuredAppMode() !== 'demo') {
        return { status: 403, data: { error: 'Simulasi pembayaran hanya tersedia pada mode demo.' } };
      }
      const tagihanId = Number(body.tagihanId);
      if (!Number.isSafeInteger(tagihanId)) return { status: 400, data: { error: 'Tagihan tidak valid' } };
      const bill = await tx.tagihan.findFirst({
        where: { id: tagihanId, pelangganId: customer.id, tenantId: context.tenantId, deletedAt: null },
        select: { id: true, jumlah: true, denda: true, status: true },
      });
      if (!bill) return { status: 404, data: { error: 'Tagihan tidak ditemukan' } };
      if (bill.status === 'lunas') return { status: 409, data: { error: 'Tagihan sudah lunas' } };

      const total = hitungRincian(bill.jumlah, bill.denda).total;
      const payment = await tx.pembayaran.create({
        data: {
          tenantId: context.tenantId,
          tagihanId: bill.id,
          pelangganId: customer.id,
          jumlah: total,
          metode: 'duitku',
          status: 'terverifikasi',
          catatan: 'Pembayaran QRIS simulasi dari Portal Pelanggan',
          tanggal: new Date(),
        },
        select: { id: true },
      });
      await tx.tagihan.update({
        where: { id: bill.id },
        data: { status: 'lunas', tanggalLunas: new Date() },
      });
      await recordCommissionLedgerTx(tx, {
        tenantId: context.tenantId,
        pembayaranId: payment.id,
        tarif: bill.jumlah,
        sumberAkuisisi: customer.sumberAkuisisi,
        komisiRateOverride: customer.komisiRate,
        isOnlinePoolPayment: true,
        metodeLabel: 'QRIS Demo',
      });
      return { status: 200, data: { ok: true } };
    }

    if (action === 'create_complaint') {
      const jenis = ['tidak_diangkut', 'sampah_menumpuk', 'lainnya'].includes(String(body.jenis))
        ? String(body.jenis)
        : 'lainnya';
      const deskripsi = typeof body.deskripsi === 'string' ? body.deskripsi.trim().slice(0, 500) : '';
      if (!deskripsi) return { status: 400, data: { error: 'Deskripsi pengaduan wajib diisi' } };
      await tx.komplain.create({
        data: {
          tenantId: context.tenantId,
          pelangganId: customer.id,
          jenis,
          deskripsi,
          status: 'baru',
        },
      });
      return { status: 201, data: { ok: true } };
    }

    if (action === 'request_pickup') {
      const kategoriPickupId = Number(body.kategoriPickupId);
      const estimasiMuatan = typeof body.estimasiMuatan === 'string' ? body.estimasiMuatan.trim().slice(0, 120) : '';
      if (!Number.isSafeInteger(kategoriPickupId) || !estimasiMuatan) {
        return { status: 400, data: { error: 'Kategori dan estimasi muatan wajib diisi' } };
      }
      const kat = await tx.kategoriPickup.findFirst({
        where: { id: kategoriPickupId, tenantId: context.tenantId, aktif: true },
        select: { id: true, tarifDasar: true },
      });
      if (!kat) return { status: 404, data: { error: 'Kategori pickup tidak ditemukan' } };
      await tx.pesananPickup.create({
        data: {
          tenantId: context.tenantId,
          noOrder: `PKP/DEMO/${Date.now().toString().slice(-4)}`,
          pelangganId: customer.id,
          namaPemesan: customer.nama,
          noTelepon: customer.noTelepon,
          alamat: customer.alamat,
          kategoriPickupId: kat.id,
          estimasiMuatan,
          tanggalJemput: new Date(),
          estimasiBiaya: kat.tarifDasar,
          metodeBayar: 'cod',
          statusBayar: 'belum_bayar',
          setoranStatus: 'belum_disetor',
          status: 'menunggu_konfirmasi',
        },
      });
      return { status: 201, data: { ok: true } };
    }

    return { status: 400, data: { error: 'Aksi portal tidak dikenali' } };
  });

  if (!result.ok) return result.response;
  return NextResponse.json(result.data.data, {
    status: result.data.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
