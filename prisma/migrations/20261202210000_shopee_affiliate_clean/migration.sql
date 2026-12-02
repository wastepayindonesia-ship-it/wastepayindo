-- Idempotent DDL for Pure Shopee Affiliate Marketplace
CREATE TABLE IF NOT EXISTS "ShopeeAffiliateProduct" (
  "id" SERIAL NOT NULL,
  "tenantId" TEXT NOT NULL,
  "kodeBarang" TEXT,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "imageUrl" TEXT NOT NULL,
  "affiliateUrl" TEXT NOT NULL,
  "originalUrl" TEXT,
  "shopId" TEXT,
  "itemId" TEXT,
  "shopName" TEXT,
  "category" TEXT NOT NULL DEFAULT 'tempat_sampah',
  "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "priceMax" DOUBLE PRECISION,
  "rating" DOUBLE PRECISION,
  "salesCount" INTEGER,
  "commissionRate" TEXT,
  "badge" TEXT,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "clicks" INTEGER NOT NULL DEFAULT 0,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ShopeeAffiliateProduct_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ShopeeAffiliateProduct_tenantId_fkey'
  ) THEN
    ALTER TABLE "ShopeeAffiliateProduct"
      ADD CONSTRAINT "ShopeeAffiliateProduct_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "ShopeeAffiliateProduct_tenantId_slug_key"
  ON "ShopeeAffiliateProduct"("tenantId", "slug");

CREATE INDEX IF NOT EXISTS "ShopeeAffiliateProduct_tenantId_isActive_isFeatured_sortOrder_idx"
  ON "ShopeeAffiliateProduct"("tenantId", "isActive", "isFeatured", "sortOrder");

CREATE INDEX IF NOT EXISTS "ShopeeAffiliateProduct_tenantId_category_isActive_idx"
  ON "ShopeeAffiliateProduct"("tenantId", "category", "isActive");

-- Multi-tenant Row Level Security (consistent with core tables)
ALTER TABLE public."ShopeeAffiliateProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ShopeeAffiliateProduct" NO FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON public."ShopeeAffiliateProduct";
CREATE POLICY tenant_isolation_policy ON public."ShopeeAffiliateProduct"
FOR ALL
USING (
  current_setting('app.is_core_superadmin', true) = 'true'
  OR current_setting('app.is_superadmin', true) = 'true'
  OR NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
  OR "tenantId" = current_setting('app.current_tenant_id', true)
)
WITH CHECK (
  current_setting('app.is_core_superadmin', true) = 'true'
  OR current_setting('app.is_superadmin', true) = 'true'
  OR NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
  OR "tenantId" = current_setting('app.current_tenant_id', true)
);

-- Seed 2 initial verified Shopee Affiliate items once if pilot tenant exists and catalog is empty
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Tenant" WHERE "id" = 'tenant-pilot-upsheru'
  ) AND NOT EXISTS (
    SELECT 1 FROM "ShopeeAffiliateProduct" WHERE "tenantId" = 'tenant-pilot-upsheru'
  ) THEN
    INSERT INTO "ShopeeAffiliateProduct" (
      "tenantId", "kodeBarang", "title", "slug", "description", "imageUrl", "affiliateUrl",
      "shopId", "itemId", "category", "price", "rating", "badge", "isFeatured", "isActive", "sortOrder", "updatedAt"
    ) VALUES (
      'tenant-pilot-upsheru',
      'TS-01',
      'Tong Sampah Injak Pedal Dustbin (40 Liter) Anti Kucing & Lalat',
      'tong-sampah-injak-pedal-dustbin-40l',
      'Tong sampah sistem injak kaki berpenutup rapat kedap bau. Direkomendasikan untuk teras rumah atau dapur agar kucing dan lalat tidak mengacak-acak sampah.',
      'https://images.unsplash.com/photo-1611284446314-60a58ac0deb9?auto=format&fit=crop&w=800&q=80',
      'https://s.shopee.co.id/907B0Fth3a?exp_info=tt_pV3oZrB2',
      '1058906924',
      '24956698925',
      'tempat_sampah',
      58000,
      4.9,
      'Rekomendasi Utama',
      true,
      true,
      1,
      NOW()
    );

    INSERT INTO "ShopeeAffiliateProduct" (
      "tenantId", "kodeBarang", "title", "slug", "description", "imageUrl", "affiliateUrl",
      "category", "price", "rating", "badge", "isFeatured", "isActive", "sortOrder", "updatedAt"
    ) VALUES (
      'tenant-pilot-upsheru',
      'TS-02',
      'Tempat Sampah Pilah 2 in 1 (40 Liter) Organik & Anorganik',
      'tempat-sampah-pilah-2in1-40l',
      'Dua ruang terpisah khusus sampah basah (organik) dan kering (anorganik/plastik). Memudahkan pemilahan sampah langsung dari rumah.',
      'https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?auto=format&fit=crop&w=800&q=80',
      'https://s.shopee.co.id/1gKaGp5tTh',
      'tempat_sampah',
      85000,
      4.9,
      'Favorit Pilah Sampah',
      true,
      true,
      2,
      NOW()
    );
  END IF;
END $$;
