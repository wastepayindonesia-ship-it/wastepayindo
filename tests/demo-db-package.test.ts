import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertDemoSeedEnvironment,
  buildDemoSeedData,
  DEMO_DISABLED_PASSWORD_SENTINEL,
} from '../scripts/seed-demo.mjs';

const ROOT = process.cwd();
const DEMO_DB_DIR = join(ROOT, 'docs', 'demo-db');

describe('Phase 9.1 Task G: Isolated Supabase / PostgreSQL Demo Database Package', () => {
  const sqlFiles = [
    '01_roles_and_schema.sql',
    '02_rls_and_estate_policies.sql',
    '03_global_reset_function.sql',
    '04_rollback.sql',
  ];

  it('includes complete initialization, RLS, global reset, rollback scripts, and runbook', () => {
    for (const file of [...sqlFiles, 'README.md']) {
      expect(existsSync(join(DEMO_DB_DIR, file))).toBe(true);
    }
    expect(existsSync(join(ROOT, 'scripts', 'seed-demo.mjs'))).toBe(true);
  });

  it('enforces explicit isolated-demo-only guard across every SQL script', () => {
    for (const file of sqlFiles) {
      const sql = readFileSync(join(DEMO_DB_DIR, file), 'utf8');
      expect(sql).toContain("wastepay.demo_db_init");
      expect(sql).toContain("isolated-demo-only");
    }
  });

  it('configures NOBYPASSRLS runtime role and hides gateway secret columns on TenantPaymentConfig', () => {
    const sql01 = readFileSync(join(DEMO_DB_DIR, '01_roles_and_schema.sql'), 'utf8');
    expect(sql01).toContain('CREATE ROLE wastepay_demo_runtime NOLOGIN NOBYPASSRLS');
    expect(sql01).toContain('REVOKE ALL ON "TenantPaymentConfig" FROM wastepay_demo_runtime');
    expect(sql01).not.toMatch(/GRANT SELECT\s*\([^)]*"apiKey"/i);
    expect(sql01).not.toMatch(/GRANT SELECT\s*\([^)]*"merchantCode"/i);
  });

  it('enforces fail-closed tenant and estate RLS policies plus atomic advisory-locked reset and rollback', () => {
    const sql02 = readFileSync(join(DEMO_DB_DIR, '02_rls_and_estate_policies.sql'), 'utf8');
    expect(sql02).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql02).toContain('FORCE ROW LEVEL SECURITY');
    expect(sql02).toContain("NULLIF(current_setting('app.current_tenant_id', true), '')");
    expect(sql02).toContain('wp_demo_estate_scope_house');
    expect(sql02).toContain('wp_demo_estate_scope_pelanggan');

    const sql03 = readFileSync(join(DEMO_DB_DIR, '03_global_reset_function.sql'), 'utf8');
    expect(sql03).toContain('pg_advisory_xact_lock(9021091)');
    expect(sql03).toContain('wastepay_authz.demo_global_reset');
    expect(sql03).toContain('pg_get_serial_sequence');
    // User references Pelanggan via ON DELETE RESTRICT so User must be cleared before Pelanggan
    expect(sql03.indexOf("'User'")).toBeGreaterThan(-1);
    expect(sql03.indexOf("'Pelanggan'")).toBeGreaterThan(-1);
    expect(sql03.indexOf("'User'")).toBeLessThan(sql03.indexOf("'Pelanggan'"));

    const seedSrc = readFileSync(join(ROOT, 'scripts', 'seed-demo.mjs'), 'utf8');
    expect(seedSrc).toContain('pg_get_serial_sequence');
    expect(seedSrc).not.toContain('$executeRawUnsafe');

    const sql04 = readFileSync(join(DEMO_DB_DIR, '04_rollback.sql'), 'utf8');
    expect(sql04).toContain('DROP SCHEMA IF EXISTS wastepay_authz CASCADE');
    expect(sql04).toContain('wp\\_demo\\_%');
  });

  it('refuses seeding outside demo mode or when WASTEPAY_DEMO_DATABASE_URL collides with live URLs', () => {
    expect(() =>
      assertDemoSeedEnvironment({
        NODE_ENV: 'production',
        WASTEPAY_APP_MODE: 'live',
        WASTEPAY_DEMO_DATABASE_URL: 'postgresql://example.invalid/demo',
      } as unknown as NodeJS.ProcessEnv)
    ).toThrow(/WASTEPAY_APP_MODE/);

    expect(() =>
      assertDemoSeedEnvironment({
        NODE_ENV: 'production',
        WASTEPAY_APP_MODE: 'demo',
      } as unknown as NodeJS.ProcessEnv)
    ).toThrow(/WASTEPAY_DEMO_DATABASE_URL/);

    const sameUrl = 'postgresql://example.invalid/shared';
    expect(() =>
      assertDemoSeedEnvironment({
        NODE_ENV: 'production',
        WASTEPAY_APP_MODE: 'demo',
        WASTEPAY_DEMO_DATABASE_URL: sameUrl,
        DATABASE_URL: sameUrl,
      } as unknown as NodeJS.ProcessEnv)
    ).toThrow(/SECURITY ABORT/);
  });

  it('builds strictly synthetic demo seed data across all 6 roles, 3 tenants, 4 estates, and 5%/10% rules', () => {
    const seed = buildDemoSeedData();
    expect(seed.tenants).toHaveLength(3);
    expect(seed.users).toHaveLength(6);
    expect(seed.estates).toHaveLength(4);
    expect(seed.pelanggan).toHaveLength(40);
    expect(seed.users.every((u) => u.password === DEMO_DISABLED_PASSWORD_SENTINEL)).toBe(true);
    expect(seed.users.every((u) => u.email.endsWith('.demo.invalid'))).toBe(true);
    expect(seed.pelanggan.some((p) => p.sumberAkuisisi === 'WASTEPAY' && p.komisiRate === 10)).toBe(true);
    expect(seed.pelanggan.some((p) => p.sumberAkuisisi === 'MITRA' && p.komisiRate === 5)).toBe(true);
  });
});
