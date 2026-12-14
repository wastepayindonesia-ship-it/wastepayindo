import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { isReadOnlyDatabasePolicy } from '@/lib/db/policy';
import { withTenantRequest } from '@/lib/tenant/authorized-request';
import { logAudit } from '@/lib/audit';
import { recordCommissionLedgerTx } from '@/lib/commission';
import { hitungRincian } from '@/lib/invoice';
import { persistBase64Image } from '@/lib/server/media-storage';

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
function json(status: number, data: unknown) { return NextResponse.json(data, { status, headers: PRIVATE }); }
function positiveId(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
async function readPayment(request: Request): Promise<Record<string, unknown> | null> {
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
      if (size > 7_010_000) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function POST(request: Request) {
  if (isReadOnlyDatabasePolicy()) {
    return json(403, { error: 'Kapabilitas belum diaktifkan dalam mode baca saja.' });
  }
  try {
    const result = await withTenantRequest(request, 'kasir', async (tx, context) => {
      if (context.isCore || context.estateScope === 'deny') return json(403, { error: 'Scope pembayaran ditolak' });
      const body = await readPayment(request);
      if (!body || Object.keys(body).some((key) => !['tagihanId', 'pelangganId', 'jumlah', 'metode', 'catatan', 'buktiBayar'].includes(key))) return json(400, { error: 'Data pembayaran tidak valid' });
      const tagihanId = positiveId(body.tagihanId);
      const pelangganId = positiveId(body.pelangganId);
      const nominal = typeof body.jumlah === 'number' || typeof body.jumlah === 'string' ? Number(body.jumlah) : NaN;
      if (!tagihanId || !pelangganId || !Number.isFinite(nominal) || nominal <= 0 || nominal > Number.MAX_SAFE_INTEGER ||
          typeof body.metode !== 'string' || !['tunai', 'transfer', 'ewallet', 'qris', 'virtual_account', 'duitku'].includes(body.metode) ||
          (body.catatan !== undefined && (typeof body.catatan !== 'string' || body.catatan.length > 2000)) ||
          (body.buktiBayar !== undefined && body.buktiBayar !== null && typeof body.buktiBayar !== 'string')) return json(400, { error: 'Data pembayaran tidak valid' });
      const customerWhere: Prisma.PelangganWhereInput = { id: pelangganId, tenantId: context.tenantId, deletedAt: null,
        ...(context.estateScope === 'single_estate' ? { house: { is: { tenantId: context.tenantId, estateId: context.estateId! } } } : {}),
      };
      const billWhere: Prisma.TagihanWhereInput = { id: tagihanId, pelangganId, tenantId: context.tenantId, deletedAt: null, pelanggan: { is: customerWhere } };
      if (!await tx.tagihan.findFirst({ where: billWhere, select: { id: true } })) return json(404, { error: 'Tagihan tidak ditemukan' });
      // Serialize all local receipts for this invoice, including pending cashier
      // receipts. A retry cannot create a second ledger entry or pending receipt.
      await tx.$queryRaw`SELECT id FROM "Tagihan" WHERE id=${tagihanId} AND "tenantId"=${context.tenantId} FOR UPDATE`;
      const bill = await tx.tagihan.findFirst({ where: billWhere, select: { id: true, jumlah: true, denda: true, status: true,
        pelanggan: { select: { sumberAkuisisi: true, komisiRate: true } },
      } });
      if (!bill) return json(404, { error: 'Tagihan tidak ditemukan' });
      if (['lunas', 'dibatalkan'].includes(bill.status) || await tx.pembayaran.findFirst({ where: { tagihanId, tenantId: context.tenantId, status: { in: ['pending', 'terverifikasi'] } }, select: { id: true } })) return json(409, { error: 'Tagihan sudah dibayar atau memiliki pembayaran yang perlu direkonsiliasi' });
      const required = hitungRincian(bill.jumlah, bill.denda).total;
      if (nominal < required) return json(400, { error: 'Nominal kurang dari total tagihan' });
      const autoApprove = context.role === 'admin' && body.metode === 'tunai';
      const evidence = await persistBase64Image(body.buktiBayar as string | null | undefined, 'pembayaran', context.tenantId);
      const payment = await tx.pembayaran.create({ data: { tagihanId, pelangganId, tenantId: context.tenantId, jumlah: nominal,
        metode: body.metode, catatan: typeof body.catatan === 'string' ? body.catatan : null, buktiBayar: evidence ?? null,
        status: autoApprove ? 'terverifikasi' : 'pending', verifiedById: autoApprove ? context.user.id : null,
      }, select: { id: true, status: true } });
      if (autoApprove) {
        const changed = await tx.tagihan.updateMany({ where: { ...billWhere, status: { notIn: ['lunas', 'dibatalkan'] } }, data: { status: 'lunas', tanggalLunas: new Date() } });
        if (changed.count !== 1) throw new Error('Invoice state changed');
        await recordCommissionLedgerTx(tx, { tenantId: context.tenantId, pembayaranId: payment.id, tarif: bill.jumlah,
          sumberAkuisisi: bill.pelanggan.sumberAkuisisi, komisiRateOverride: bill.pelanggan.komisiRate,
          isOnlinePoolPayment: false, metodeLabel: body.metode,
        });
      }
      await logAudit('create', 'Pembayaran', payment.id, null, { tagihanId, pelangganId, jumlah: nominal, status: payment.status }, { tx, tenantId: context.tenantId, actorId: context.user.id });
      // No live gateway/notification execution inside the money transaction.
      return json(201, { ...payment, message: autoApprove ? 'Pembayaran tunai dicatat dan tagihan lunas' : 'Pembayaran dicatat, menunggu verifikasi admin' });
    });
    return result.ok ? result.data : result.response;
  } catch { return json(503, { error: 'Pembayaran tidak dapat dicatat; lakukan rekonsiliasi sebelum mencoba kembali' }); }
}

export async function GET(request: Request) {
  try {
    const result = await withTenantRequest(request, 'kasir', async (tx, context) => {
      if (context.isCore || context.estateScope === 'deny') return json(403, { error: 'Scope pembayaran ditolak' });
      const params = new URL(request.url).searchParams;
      const tagihanId = params.has('tagihanId') ? positiveId(params.get('tagihanId')) : undefined;
      const pelangganId = params.has('pelangganId') ? positiveId(params.get('pelangganId')) : undefined;
      const status = params.get('status');
      if (tagihanId === null || pelangganId === null || (status && !['pending', 'terverifikasi', 'ditolak'].includes(status))) return json(400, { error: 'Filter tidak valid' });
      const customer: Prisma.PelangganWhereInput = { tenantId: context.tenantId,
        ...(context.estateScope === 'single_estate' ? { house: { is: { tenantId: context.tenantId, estateId: context.estateId! } } } : {}),
      };
      const rows = await tx.pembayaran.findMany({ where: { tenantId: context.tenantId,
        ...(tagihanId ? { tagihanId } : {}), ...(pelangganId ? { pelangganId } : {}), ...(status ? { status } : {}),
        pelanggan: { is: customer }, tagihan: { is: { tenantId: context.tenantId, pelanggan: { is: customer } } },
      }, select: { id: true, tanggal: true, jumlah: true, metode: true, status: true, buktiBayar: true, pelangganId: true,
        pelanggan: { select: { id: true, nama: true, kodePelanggan: true } },
        tagihan: { select: { pelangganId: true, bulan: true, tahun: true, jumlah: true } },
      }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 200 });
      return json(200, rows.filter((row) => row.pelangganId === row.tagihan.pelangganId).map(({ pelangganId: _customerId, ...row }) => ({
        ...row, buktiBayar: row.buktiBayar ? `/api/pembayaran/${row.id}/bukti` : null,
        tagihan: { bulan: row.tagihan.bulan, tahun: row.tagihan.tahun, jumlah: row.tagihan.jumlah },
      })));
    });
    return result.ok ? result.data : result.response;
  } catch { return json(503, { error: 'Pembayaran tidak tersedia' }); }
}
