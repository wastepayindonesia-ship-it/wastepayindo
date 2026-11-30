import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { assertAuthorizedRole, handleCorsPreflight, buildCorsHeaders } from '@/lib/server/wastepay-backend-core-services';
import { getCuratedAffiliateProducts, setShopeeAffiliateLink, getShopeeAffiliateMap, writeLocalAffiliateMap } from '@/lib/shopee-affiliate-store';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const session = await getSession(request);
    const rbac = assertAuthorizedRole(session, ['superadmin', 'admin', 'kasir']);
    if (!rbac.authorized) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status, headers: buildCorsHeaders(request) });
    }

    const products = await getCuratedAffiliateProducts();
    const affiliateMap = await getShopeeAffiliateMap();

    return NextResponse.json(
      {
        ok: true,
        data: products,
        affiliateMap,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    console.error('Error fetching affiliate products in admin:', error);
    return NextResponse.json(
      { ok: false, error: 'Gagal memuat daftar produk affiliate' },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession(request);
    const rbac = assertAuthorizedRole(session, ['superadmin', 'admin']);
    if (!rbac.authorized) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status, headers: buildCorsHeaders(request) });
    }

    const body = await request.json();

    // Dukung update single { kodeBarang, shopeeUrl } atau batch { batch: { "TS-01": "..." } }
    if (body.batch && typeof body.batch === 'object') {
      const current = await getShopeeAffiliateMap();
      for (const [k, v] of Object.entries(body.batch)) {
        if (typeof v === 'string') {
          current[k] = v.trim();
        }
      }
      writeLocalAffiliateMap(current);
      try {
        await prisma.pengaturan.upsert({
          where: { key: 'shopee_affiliate_links' },
          create: { key: 'shopee_affiliate_links', value: JSON.stringify(current) },
          update: { value: JSON.stringify(current) },
        });
      } catch (err) {
        console.warn('Gagal upsert ke DB Pengaturan:', err);
      }
      const updatedProducts = await getCuratedAffiliateProducts();
      return NextResponse.json(
        { ok: true, message: 'Batch link Shopee Affiliate berhasil disimpan', affiliateMap: current, data: updatedProducts },
        { headers: buildCorsHeaders(request) }
      );
    }

    const { kodeBarang, shopeeUrl } = body;
    if (!kodeBarang || !shopeeUrl) {
      return NextResponse.json(
        { ok: false, error: 'kodeBarang dan shopeeUrl wajib diisi' },
        { status: 400, headers: buildCorsHeaders(request) }
      );
    }

    const updatedMap = await setShopeeAffiliateLink(kodeBarang, shopeeUrl);
    const updatedProducts = await getCuratedAffiliateProducts();

    return NextResponse.json(
      {
        ok: true,
        message: `Link Shopee Affiliate untuk ${kodeBarang} berhasil disimpan`,
        affiliateMap: updatedMap,
        data: updatedProducts,
      },
      { headers: buildCorsHeaders(request) }
    );
  } catch (error) {
    console.error('Error updating affiliate link:', error);
    return NextResponse.json(
      { ok: false, error: 'Gagal menyimpan link Shopee Affiliate' },
      { status: 500, headers: buildCorsHeaders(request) }
    );
  }
}
