import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { DEFAULT_MARKETPLACE_PRODUCTS, MarketplaceProductItem } from '@/lib/default-products';

const JSON_FILE_PATH = path.join(process.cwd(), 'data', 'shopee_affiliate_links.json');

/**
 * Membaca peta custom affiliate links dari file JSON lokal
 */
export function readLocalAffiliateMap(): Record<string, string> {
  try {
    if (fs.existsSync(JSON_FILE_PATH)) {
      const raw = fs.readFileSync(JSON_FILE_PATH, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('Gagal membaca data/shopee_affiliate_links.json:', err);
  }
  return {};
}

/**
 * Menyimpan peta custom affiliate links ke file JSON lokal
 */
export function writeLocalAffiliateMap(map: Record<string, string>): void {
  try {
    const dir = path.dirname(JSON_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(JSON_FILE_PATH, JSON.stringify(map, null, 2), 'utf-8');
  } catch (err) {
    console.error('Gagal menulis data/shopee_affiliate_links.json:', err);
  }
}

/**
 * Mengambil peta gabungan affiliate links (dari DB Pengaturan dan JSON file fallback)
 */
export async function getShopeeAffiliateMap(): Promise<Record<string, string>> {
  const localMap = readLocalAffiliateMap();
  try {
    const setting = await prisma.pengaturan.findUnique({
      where: { key: 'shopee_affiliate_links' },
    });
    if (setting && setting.value) {
      const dbMap = JSON.parse(setting.value);
      return { ...localMap, ...dbMap };
    }
  } catch (err) {
    // Abaikan jika DB sedang offline atau belum termigrasi, gunakan localMap
  }
  return localMap;
}

/**
 * Menyimpan satu link affiliate berdasarkan kodeBarang atau slug
 */
export async function setShopeeAffiliateLink(identifier: string, url: string): Promise<Record<string, string>> {
  const current = await getShopeeAffiliateMap();
  current[identifier] = url.trim();

  // Simpan ke local file
  writeLocalAffiliateMap(current);

  // Simpan ke DB Pengaturan
  try {
    await prisma.pengaturan.upsert({
      where: { key: 'shopee_affiliate_links' },
      create: {
        key: 'shopee_affiliate_links',
        value: JSON.stringify(current),
      },
      update: {
        value: JSON.stringify(current),
      },
    });
  } catch (err) {
    console.warn('Simpan ke DB Pengaturan gagal, file JSON tersimpan:', err);
  }

  return current;
}

/**
 * Memperbarui produk dengan link affiliate kustom jika ada
 */
export function enrichProductWithAffiliate(
  product: MarketplaceProductItem,
  affiliateMap: Record<string, string>
): MarketplaceProductItem {
  const customUrl =
    affiliateMap[product.kodeBarang] ||
    affiliateMap[product.slug] ||
    affiliateMap[String(product.id)];

  if (customUrl) {
    return {
      ...product,
      shopeeUrl: customUrl,
      isShopeeAffiliate: true,
    };
  }
  return product;
}

/**
 * Mendapatkan seluruh daftar produk kurasi dengan link affiliate terupdate
 */
export async function getCuratedAffiliateProducts(): Promise<MarketplaceProductItem[]> {
  const affiliateMap = await getShopeeAffiliateMap();
  return DEFAULT_MARKETPLACE_PRODUCTS.map((p) => enrichProductWithAffiliate(p, affiliateMap));
}
