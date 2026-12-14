/**
 * Live PostgreSQL 18.7 Security Attestation & Isolation Suite (Phase 5).
 *
 * Uses a completely disposable local PostgreSQL cluster (`initdb` in os.tmpdir(),
 * Unix socket only, synthetic data only). Never connects to production or Supabase.
 * Gate: WASTEPAY_RLS_TEST=1
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { startTestCluster, type TestCluster } from './helpers/pg-test-cluster';
import { CANONICAL_SCHEMA, SCHEMA_DERIVED, SCHEMA_DERIVED_ALTERS } from './helpers/canonical-schema';
import {
  MANAGED_READONLY_ATTESTATION_SQL,
  MANAGED_READONLY_V3_ATTESTATION_SQL,
} from '../src/lib/db/read-only-attestation.mjs';
import { createPgPool } from '../src/lib/pg-pool';
import { getTenantDb } from '../src/lib/tenant/db-manager';

const ENABLED = process.env.WASTEPAY_RLS_TEST === '1';

let cluster: TestCluster;
const ROOT = path.resolve(import.meta.dirname, '..');

function socketUrl(user: string, db: string) {
  return `postgresql://${user}@${encodeURIComponent(cluster.socketDir)}:${cluster.port}/${db}`;
}

async function execAsPostgres(db: string, sql: string) {
  const client = new pg.Client({ host: cluster.socketDir, port: cluster.port, user: 'postgres', database: db });
  await client.connect();
  try {
    return await client.query(sql);
  } finally {
    await client.end();
  }
}

describe.skipIf(!ENABLED)('Phase 5: Live PostgreSQL 18.7 managed-readonly-v2 attestation & isolation', () => {
  const DB_MANAGED = 'wastepay_managed_attest';
  const DB_WRITE_TEST = 'wastepay_rls_write_check';
  const createdPools: pg.Pool[] = [];

  beforeAll(async () => {
    cluster = await startTestCluster();

    // 1. Explicit database identity verification before any security DDL
    expect(cluster.socketDir.startsWith(os.tmpdir())).toBe(true);
    const idCheck = await execAsPostgres(
      'postgres',
      'SELECT current_database() AS db, inet_server_addr() AS addr, current_setting(\'server_version_num\')::int AS ver'
    );
    expect(idCheck.rows[0].db).toBe('postgres');
    expect(idCheck.rows[0].addr).toBeNull(); // Unix socket only, no TCP remote
    expect(idCheck.rows[0].ver).toBeGreaterThanOrEqual(180000);

    // 2. Create restricted 11 group roles + 5 login principals (all NOSUPERUSER NOBYPASSRLS NOINHERIT)
    await execAsPostgres(
      'postgres',
      `
      CREATE ROLE wastepay_migration NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_authorizer NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_app_runtime NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_identity NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_admin NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_core NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_worker NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_customer_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_operations_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_cashier_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_driver_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
      CREATE ROLE wastepay_bypass_rogue NOLOGIN NOINHERIT NOSUPERUSER BYPASSRLS;

      CREATE ROLE app_runtime_login LOGIN INHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE identity_login LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE admin_login LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE core_login LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE worker_login LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE rogue_login LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;

      GRANT wastepay_app_runtime TO app_runtime_login WITH INHERIT TRUE, SET TRUE;
      GRANT wastepay_identity TO identity_login WITH INHERIT TRUE, SET FALSE;
      GRANT wastepay_admin TO admin_login WITH INHERIT TRUE, SET FALSE;
      GRANT wastepay_core TO core_login WITH INHERIT TRUE, SET FALSE;
      GRANT wastepay_worker TO worker_login WITH INHERIT TRUE, SET FALSE;

      GRANT wastepay_customer_read, wastepay_operations_read, wastepay_cashier_read, wastepay_driver_read
        TO wastepay_app_runtime WITH INHERIT FALSE, SET TRUE;

      GRANT wastepay_app_runtime, wastepay_bypass_rogue TO rogue_login WITH INHERIT TRUE;
      `
    );
    await execAsPostgres('postgres', `CREATE DATABASE ${DB_MANAGED}`);
    await execAsPostgres('postgres', `CREATE DATABASE ${DB_WRITE_TEST}`);

    // 3. Provision managed private schema wastepay_data (68 tables) + wastepay_authz on DB_MANAGED
    await execAsPostgres(
      DB_MANAGED,
      `
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      REVOKE CREATE ON SCHEMA public FROM wastepay_migration;
      CREATE SCHEMA wastepay_data AUTHORIZATION wastepay_migration;
      CREATE SCHEMA wastepay_authz AUTHORIZATION wastepay_authorizer;
      REVOKE ALL ON SCHEMA wastepay_data FROM PUBLIC;
      REVOKE ALL ON SCHEMA wastepay_authz FROM PUBLIC;

      GRANT USAGE ON SCHEMA wastepay_data TO
        wastepay_app_runtime, wastepay_identity, wastepay_admin, wastepay_core, wastepay_worker,
        wastepay_customer_read, wastepay_operations_read, wastepay_cashier_read, wastepay_driver_read;
      GRANT USAGE ON SCHEMA wastepay_authz TO
        wastepay_app_runtime, wastepay_identity, wastepay_admin, wastepay_core, wastepay_worker,
        wastepay_customer_read, wastepay_operations_read, wastepay_cashier_read, wastepay_driver_read;

      ALTER DEFAULT PRIVILEGES FOR ROLE wastepay_migration IN SCHEMA wastepay_data
        REVOKE ALL ON TABLES FROM PUBLIC;
      ALTER DEFAULT PRIVILEGES FOR ROLE wastepay_migration IN SCHEMA wastepay_data
        REVOKE ALL ON SEQUENCES FROM PUBLIC;
      ALTER DEFAULT PRIVILEGES FOR ROLE wastepay_migration IN SCHEMA wastepay_data
        REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

      CREATE TABLE wastepay_authz.cutover_receipt (
        id serial PRIMARY KEY,
        policy_version text NOT NULL UNIQUE,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE wastepay_authz.cutover_receipt OWNER TO wastepay_authorizer;
      REVOKE ALL ON TABLE wastepay_authz.cutover_receipt FROM PUBLIC;
      GRANT SELECT ON TABLE wastepay_authz.cutover_receipt TO
        wastepay_app_runtime, wastepay_identity, wastepay_admin, wastepay_core, wastepay_worker;
      INSERT INTO wastepay_authz.cutover_receipt (policy_version) VALUES ('p0-managed-readonly-v2');

      CREATE FUNCTION wastepay_authz.current_tenant_id() RETURNS text
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
      AS $$ SELECT NULLIF(pg_catalog.current_setting('app.current_tenant_id', true), '') $$;
      ALTER FUNCTION wastepay_authz.current_tenant_id() OWNER TO wastepay_authorizer;
      REVOKE ALL ON FUNCTION wastepay_authz.current_tenant_id() FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION wastepay_authz.current_tenant_id() TO
        wastepay_app_runtime, wastepay_customer_read, wastepay_operations_read, wastepay_cashier_read, wastepay_driver_read;

      CREATE FUNCTION wastepay_authz.admin_only_helper() RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
      AS $$ SELECT true $$;
      ALTER FUNCTION wastepay_authz.admin_only_helper() OWNER TO wastepay_authorizer;
      REVOKE ALL ON FUNCTION wastepay_authz.admin_only_helper() FROM PUBLIC;
      `
    );

    // Replay 66 canonical + schema-derived tables into wastepay_data
    const client = new pg.Client({ host: cluster.socketDir, port: cluster.port, user: 'postgres', database: DB_MANAGED });
    await client.connect();
    try {
      await client.query(readFileSync(SCHEMA_DERIVED, 'utf8'));
      await client.query(readFileSync(path.join(ROOT, 'tests/fixtures/canonical-schema-pg.generated.sql'), 'utf8'));
      await client.query(readFileSync(SCHEMA_DERIVED_ALTERS, 'utf8'));
      const publicTables = await client.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
      );
      for (const { tablename } of publicTables.rows) {
        await client.query(`ALTER TABLE public."${tablename}" SET SCHEMA wastepay_data`);
      }
      await client.query(`
        CREATE TABLE wastepay_data."_RuteKelurahans" ("A" integer NOT NULL, "B" integer NOT NULL);
        CREATE TABLE wastepay_data."_RuteZonas" ("A" integer NOT NULL, "B" integer NOT NULL);
      `);
      // Enforce ownership, RLS, FORCE RLS, and revoke PUBLIC on all 68 tables
      const tables = await client.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'wastepay_data' ORDER BY tablename`
      );
      expect(tables.rows).toHaveLength(68);
      for (const { tablename } of tables.rows) {
        const q = `wastepay_data."${tablename}"`;
        await client.query(`ALTER TABLE ${q} OWNER TO wastepay_migration`);
        await client.query(`REVOKE ALL ON TABLE ${q} FROM PUBLIC`);
        await client.query(`ALTER TABLE ${q} ENABLE ROW LEVEL SECURITY`);
        await client.query(`ALTER TABLE ${q} FORCE ROW LEVEL SECURITY`);
      }

      // Narrow grants & strict fail-closed tenant policies on key test tables
      await client.query(`
        INSERT INTO wastepay_data."Tenant" (id, slug, "namaMitra", status, "updatedAt")
        VALUES ('tenant-a', 'a', 'Tenant A', 'aktif', now()), ('tenant-b', 'b', 'Tenant B', 'aktif', now());
        INSERT INTO wastepay_data."Pelanggan" ("kodePelanggan", nama, "noTelepon", alamat, "tenantId", "updatedAt")
        VALUES ('A-001', 'Synthetic A', '0000-A', 'Addr A', 'tenant-a', now()),
               ('B-001', 'Synthetic B', '0000-B', 'Addr B', 'tenant-b', now());
        INSERT INTO wastepay_data."AuditLog" (aksi, entitas, "entitasId", "tenantId")
        VALUES ('create', 'Pelanggan', 1, 'tenant-a'), ('create', 'Pelanggan', 2, 'tenant-b');
        INSERT INTO wastepay_data."User" (email, password, nama, role, "tenantId", "updatedAt")
        VALUES ('id-a-synthetic', 'hash-secret', 'User A', 'kasir', 'tenant-a', now());

        DROP POLICY IF EXISTS tenant_isolation_policy ON wastepay_data."Pelanggan";
        DROP POLICY IF EXISTS tenant_isolation_policy ON wastepay_data."AuditLog";
        CREATE POLICY tenant_iso ON wastepay_data."Pelanggan" FOR ALL
          USING ("tenantId" = wastepay_authz.current_tenant_id())
          WITH CHECK ("tenantId" = wastepay_authz.current_tenant_id());
        CREATE POLICY tenant_iso ON wastepay_data."AuditLog" FOR ALL
          USING ("tenantId" = wastepay_authz.current_tenant_id())
          WITH CHECK ("tenantId" = wastepay_authz.current_tenant_id());

        GRANT SELECT ON wastepay_data."Pelanggan", wastepay_data."AuditLog" TO
          wastepay_app_runtime, wastepay_customer_read, wastepay_operations_read, wastepay_cashier_read, wastepay_driver_read;
        GRANT SELECT (id, email, nama, role, "tenantId", aktif, "tokenVersion") ON wastepay_data."User" TO wastepay_identity;
        GRANT SELECT (id, slug, "namaMitra", status) ON wastepay_data."Tenant" TO wastepay_core, wastepay_identity;
      `);

      // Separate disposable DB for testing DML RLS & GUC override behavior
      await execAsPostgres(
        DB_WRITE_TEST,
        `
        CREATE SCHEMA wastepay_data AUTHORIZATION wastepay_migration;
        REVOKE ALL ON SCHEMA wastepay_data FROM PUBLIC;
        GRANT USAGE ON SCHEMA wastepay_data TO wastepay_app_runtime;
        CREATE TABLE wastepay_data."Pelanggan" (
          id serial PRIMARY KEY,
          nama text NOT NULL,
          "tenantId" text NOT NULL
        );
        CREATE TABLE wastepay_data."AuditLog" (
          id serial PRIMARY KEY,
          action text NOT NULL,
          "tenantId" text NOT NULL
        );
        ALTER TABLE wastepay_data."Pelanggan" OWNER TO wastepay_migration;
        ALTER TABLE wastepay_data."AuditLog" OWNER TO wastepay_migration;
        ALTER TABLE wastepay_data."Pelanggan" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE wastepay_data."Pelanggan" FORCE ROW LEVEL SECURITY;
        ALTER TABLE wastepay_data."AuditLog" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE wastepay_data."AuditLog" FORCE ROW LEVEL SECURITY;
        CREATE POLICY strict_tenant ON wastepay_data."Pelanggan" FOR ALL
          USING ("tenantId" = NULLIF(current_setting('app.current_tenant_id', true), ''))
          WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant_id', true), ''));
        CREATE POLICY strict_audit ON wastepay_data."AuditLog" FOR ALL
          USING ("tenantId" = NULLIF(current_setting('app.current_tenant_id', true), ''))
          WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant_id', true), ''));
        INSERT INTO wastepay_data."Pelanggan" (nama, "tenantId") VALUES ('A1', 'tenant-a'), ('B1', 'tenant-b');
        INSERT INTO wastepay_data."AuditLog" (action, "tenantId") VALUES ('create', 'tenant-a');
        GRANT SELECT, INSERT, UPDATE, DELETE ON wastepay_data."Pelanggan" TO wastepay_app_runtime;
        GRANT USAGE ON SEQUENCE wastepay_data."Pelanggan_id_seq" TO wastepay_app_runtime;
        GRANT SELECT, INSERT ON wastepay_data."AuditLog" TO wastepay_app_runtime;
        `
      );
    } finally {
      await client.end();
    }
  }, 120_000);

  afterEach(async () => {
    vi.unstubAllEnvs();
    while (createdPools.length > 0) {
      await createdPools.pop()!.end().catch(() => {});
    }
  });

  afterAll(async () => {
    if (cluster) await cluster.stop();
  });

  function stubManagedProd() {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v2');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v2');
  }

  it('admits all 5 restricted groups through real createPgPool + MANAGED_READONLY_ATTESTATION_SQL and rejects rogue roles', async () => {
    stubManagedProd();

    for (const [login, group] of [
      ['app_runtime_login', 'wastepay_app_runtime'],
      ['identity_login', 'wastepay_identity'],
      ['admin_login', 'wastepay_admin'],
      ['core_login', 'wastepay_core'],
      ['worker_login', 'wastepay_worker'],
    ] as const) {
      const pool = createPgPool(socketUrl(login, DB_MANAGED), 2, group);
      createdPools.push(pool);
      const res = await pool.query('SELECT current_setting(\'search_path\') AS sp, current_setting(\'default_transaction_read_only\') AS ro');
      expect(res.rows[0].sp).toBe('pg_catalog,wastepay_data,pg_temp');
      expect(res.rows[0].ro).toBe('on');
    }

    // Rogue login inheriting BYPASSRLS fails real DB attestation
    const roguePool = createPgPool(socketUrl('rogue_login', DB_MANAGED), 1, 'wastepay_app_runtime');
    createdPools.push(roguePool);
    await expect(roguePool.query('SELECT 1')).rejects.toThrow('Restricted database attestation failed');

    // Wrong expectedGroup fails attestation
    const mismatchPool = createPgPool(socketUrl('identity_login', DB_MANAGED), 1, 'wastepay_app_runtime');
    createdPools.push(mismatchPool);
    await expect(mismatchPool.query('SELECT 1')).rejects.toThrow('Restricted database attestation failed');
  });

  it('rejects legacy receipt p0-readonly-v1, missing FORCE RLS, unsafe views, and CREATE grants in live SQL', async () => {
    const client = new pg.Client({ host: cluster.socketDir, port: cluster.port, user: 'app_runtime_login', database: DB_MANAGED });
    await client.connect();
    try {
      // Positive baseline
      expect((await client.query(MANAGED_READONLY_ATTESTATION_SQL, ['wastepay_app_runtime'])).rows[0].safe).toBe(true);

      // 1) Legacy receipt only -> false
      await execAsPostgres(DB_MANAGED, `UPDATE wastepay_authz.cutover_receipt SET policy_version = 'p0-readonly-v1'`);
      expect((await client.query(MANAGED_READONLY_ATTESTATION_SQL, ['wastepay_app_runtime'])).rows[0].safe).toBe(false);
      await execAsPostgres(DB_MANAGED, `UPDATE wastepay_authz.cutover_receipt SET policy_version = 'p0-managed-readonly-v2'`);

      // 2) Missing FORCE RLS on 1 table -> false
      await execAsPostgres(DB_MANAGED, `ALTER TABLE wastepay_data."Pelanggan" NO FORCE ROW LEVEL SECURITY`);
      expect((await client.query(MANAGED_READONLY_ATTESTATION_SQL, ['wastepay_app_runtime'])).rows[0].safe).toBe(false);
      await execAsPostgres(DB_MANAGED, `ALTER TABLE wastepay_data."Pelanggan" FORCE ROW LEVEL SECURITY`);

      // 3) Unsafe view without security_invoker=true -> false
      await execAsPostgres(DB_MANAGED, `CREATE VIEW wastepay_data.unsafe_v AS SELECT 1 AS ok`);
      expect((await client.query(MANAGED_READONLY_ATTESTATION_SQL, ['wastepay_app_runtime'])).rows[0].safe).toBe(false);
      await execAsPostgres(DB_MANAGED, `DROP VIEW wastepay_data.unsafe_v`);

      // 4) Runtime CREATE on wastepay_data -> false
      await execAsPostgres(DB_MANAGED, `GRANT CREATE ON SCHEMA wastepay_data TO wastepay_app_runtime`);
      expect((await client.query(MANAGED_READONLY_ATTESTATION_SQL, ['wastepay_app_runtime'])).rows[0].safe).toBe(false);
      await execAsPostgres(DB_MANAGED, `REVOKE CREATE ON SCHEMA wastepay_data FROM wastepay_app_runtime`);

      // 5) Migration CREATE on public -> false
      await execAsPostgres(DB_MANAGED, `GRANT CREATE ON SCHEMA public TO wastepay_migration`);
      expect((await client.query(MANAGED_READONLY_ATTESTATION_SQL, ['wastepay_app_runtime'])).rows[0].safe).toBe(false);
      await execAsPostgres(DB_MANAGED, `REVOKE CREATE ON SCHEMA public FROM wastepay_migration`);
    } finally {
      await client.end();
    }
  });

  it('enforces RLS fail-closed, cross-tenant SELECT/INSERT/UPDATE/DELETE denial, pool isolation, and rollback containment', async () => {
    // 1. In read-only managed DB: unset tenant context sees 0 rows; Tenant A sees only Tenant A
    stubManagedProd();
    const roPool = createPgPool(socketUrl('app_runtime_login', DB_MANAGED), 1, 'wastepay_app_runtime');
    createdPools.push(roPool);

    const noCtx = await roPool.query('SELECT "kodePelanggan" FROM "Pelanggan"');
    expect(noCtx.rows).toEqual([]);

    const client = await roPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      const resA = await client.query('SELECT "kodePelanggan" FROM "Pelanggan"');
      expect(resA.rows.map((r) => r.kodePelanggan)).toEqual(['A-001']);
      await client.query('COMMIT');

      // Context reset after COMMIT on pooled connection
      const afterCommit = await client.query(`SELECT current_setting('app.current_tenant_id', true) AS ctx`);
      expect(afterCommit.rows[0].ctx ?? '').toBe('');
      expect((await client.query('SELECT "kodePelanggan" FROM "Pelanggan"')).rows).toEqual([]);

      // Context reset after ROLLBACK
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_tenant_id', 'tenant-b', true)`);
      await client.query('ROLLBACK');
      expect((await client.query('SELECT "kodePelanggan" FROM "Pelanggan"')).rows).toEqual([]);

      // Read-only enforcement blocks INSERT/UPDATE/DELETE and DDL (SQLSTATE 25006)
      await expect(client.query(`INSERT INTO "Pelanggan" ("kodePelanggan", nama, "tenantId", "updatedAt") VALUES ('X', 'X', 'tenant-a', now())`)).rejects.toThrow(/read-only/i);
      await expect(client.query(`UPDATE "AuditLog" SET aksi = 'tampered'`)).rejects.toThrow(/read-only/i);
      await expect(client.query(`DELETE FROM "AuditLog"`)).rejects.toThrow(/read-only/i);
      await expect(client.query(`CREATE TABLE wastepay_data."Rogue" (id int)`)).rejects.toThrow(/read-only|permission denied/i);
    } finally {
      client.release();
    }

    // 2. Cross-tenant DML denial in writable RLS DB + proof that revoked DML grants survive GUC override
    const rwClient = new pg.Client({ host: cluster.socketDir, port: cluster.port, user: 'app_runtime_login', database: DB_WRITE_TEST });
    await rwClient.connect();
    try {
      await rwClient.query('BEGIN');
      await rwClient.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      // Cross-tenant SELECT, UPDATE, DELETE return 0 rows; cross-tenant INSERT throws RLS 42501
      expect((await rwClient.query(`SELECT * FROM wastepay_data."Pelanggan" WHERE "tenantId" = 'tenant-b'`)).rowCount).toBe(0);
      expect((await rwClient.query(`UPDATE wastepay_data."Pelanggan" SET nama = 'hacked' WHERE "tenantId" = 'tenant-b'`)).rowCount).toBe(0);
      expect((await rwClient.query(`DELETE FROM wastepay_data."Pelanggan" WHERE "tenantId" = 'tenant-b'`)).rowCount).toBe(0);
      await expect(rwClient.query(`INSERT INTO wastepay_data."Pelanggan" (nama, "tenantId") VALUES ('Smuggled', 'tenant-b')`)).rejects.toThrow(/row-level security/i);
      await rwClient.query('ROLLBACK');
      // AuditLog UPDATE/DELETE denied by missing grant (42501)
      await rwClient.query('BEGIN');
      await rwClient.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await expect(rwClient.query(`UPDATE wastepay_data."AuditLog" SET action = 'hacked'`)).rejects.toThrow(/permission denied/i);
      await rwClient.query('ROLLBACK');
      await rwClient.query('BEGIN');
      await rwClient.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await expect(rwClient.query(`DELETE FROM wastepay_data."AuditLog"`)).rejects.toThrow(/permission denied/i);
      await rwClient.query('ROLLBACK');
    } finally {
      await rwClient.end();
    }
  });

  it('enforces NOINHERIT, unauthorized SET ROLE denial, column credential isolation, function privileges, and GUC override limits', async () => {
    const appClient = new pg.Client({ host: cluster.socketDir, port: cluster.port, user: 'app_runtime_login', database: DB_MANAGED });
    await appClient.connect();
    try {
      // Role inheritance & SET ROLE restrictions
      const hasInherit = await appClient.query(`SELECT pg_has_role(current_user, 'wastepay_driver_read', 'USAGE') AS u`);
      expect(hasInherit.rows[0].u).toBe(false);

      await appClient.query('BEGIN');
      await appClient.query('SET LOCAL ROLE wastepay_driver_read');
      await appClient.query('RESET ROLE');
      await expect(appClient.query('SET LOCAL ROLE wastepay_migration')).rejects.toThrow(/permission denied/i);
      await appClient.query('ROLLBACK');

      await appClient.query('BEGIN');
      await expect(appClient.query('SET LOCAL ROLE wastepay_core')).rejects.toThrow(/permission denied/i);
      await appClient.query('ROLLBACK');

      // Runtime cannot access User.password or any User table columns, and cannot execute admin_only_helper
      await expect(appClient.query(`SELECT password FROM wastepay_data."User"`)).rejects.toThrow(/permission denied/i);
      await expect(appClient.query(`SELECT wastepay_authz.admin_only_helper()`)).rejects.toThrow(/permission denied/i);
      await expect(appClient.query(`CREATE TABLE wastepay_data."Sneaky" (id int)`)).rejects.toThrow(/permission denied/i);

      // IMPORTANT SECURITY PROOF: default_transaction_read_only=on in PG session options CAN be overridden
      // by `SET default_transaction_read_only = off`, so DML revoke (42501) is what truly enforces read-only!
      await appClient.query(`SET default_transaction_read_only = off`);
      await expect(
        appClient.query(`INSERT INTO wastepay_data."Pelanggan" ("kodePelanggan", nama, "tenantId", "updatedAt") VALUES ('X', 'X', 'tenant-a', now())`)
      ).rejects.toThrow(/permission denied/i);
    } finally {
      await appClient.end();
    }

    // Identity login can read narrow User columns (no password!) and cannot read Pelanggan business table
    const idClient = new pg.Client({ host: cluster.socketDir, port: cluster.port, user: 'identity_login', database: DB_MANAGED });
    await idClient.connect();
    try {
      const u = await idClient.query(`SELECT id, email, role FROM wastepay_data."User"`);
      expect(u.rows).toHaveLength(1);
      await expect(idClient.query(`SELECT password FROM wastepay_data."User"`)).rejects.toThrow(/permission denied/i);
      await expect(idClient.query(`SELECT * FROM wastepay_data."Pelanggan"`)).rejects.toThrow(/permission denied/i);
    } finally {
      await idClient.end();
    }

    // Dedicated tenant DB access stays fail-closed under managed-readonly-v2
    stubManagedProd();
    expect(() =>
      getTenantDb({
        id: 'tenant-dedicated',
        slug: 'dedicated',
        namaMitra: 'Dedicated',
        status: 'aktif',
        domains: [],
        dbConfig: { isDedicated: true, connectionString: socketUrl('app_runtime_login', DB_MANAGED) },
      } as never)
    ).toThrow('Dedicated tenant database access is disabled in restricted or read-only deployment');
  });
});

describe.skipIf(!ENABLED)('Phase 6: Live PostgreSQL 18.7 P0 Remediation & 26 Adversarial Scenarios (managed-readonly-v3)', () => {
  const DB_V3 = 'wastepay_managed_v3';
  const createdPools: pg.Pool[] = [];
  let v3Cluster: TestCluster;

  async function execV3(db: string, sql: string, user = 'postgres') {
    const client = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user, database: db });
    await client.connect();
    try {
      return await client.query(sql);
    } finally {
      await client.end();
    }
  }

  function v3SocketUrl(user: string) {
    return `postgresql://${user}@${encodeURIComponent(v3Cluster.socketDir)}:${v3Cluster.port}/${DB_V3}`;
  }

  function stubManagedV3() {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v3');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v3');
  }

  async function attestAs(user: string, expectedGroup = 'wastepay_app_runtime'): Promise<boolean> {
    const c = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user, database: DB_V3 });
    await c.connect();
    try {
      const res = await c.query<{ safe: boolean }>(MANAGED_READONLY_V3_ATTESTATION_SQL, [expectedGroup]);
      return Boolean(res.rows[0]?.safe);
    } finally {
      await c.end();
    }
  }

  beforeAll(async () => {
    v3Cluster = await startTestCluster();
    expect(v3Cluster.socketDir.startsWith(os.tmpdir())).toBe(true);

    const idCheck = await execV3(
      'postgres',
      `SELECT current_database() AS db, inet_server_addr() AS addr, current_setting('server_version_num')::int AS ver`
    );
    expect(idCheck.rows[0].db).toBe('postgres');
    expect(idCheck.rows[0].addr).toBeNull();

    // Create 11 group roles + dedicated login principals + rogue test roles (intentionally broken graph first to test SQL remediation 03)
    await execV3(
      'postgres',
      `
      CREATE ROLE wastepay_migration NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_authorizer NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_app_runtime NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_identity NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_admin NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_core NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_worker NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_customer_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_operations_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_cashier_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_driver_read NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE wastepay_writer_rogue NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;

      CREATE ROLE app_runtime_login LOGIN INHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE app_identity_login LOGIN INHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE app_admin_login LOGIN INHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE app_core_login LOGIN INHERIT NOSUPERUSER NOBYPASSRLS;
      CREATE ROLE app_worker_login LOGIN INHERIT NOSUPERUSER NOBYPASSRLS;

      -- Deliberately start with broken PG 18 SET FALSE (to reproduce P0-03 before SQL 03 fixes it)
      GRANT wastepay_app_runtime TO app_runtime_login WITH INHERIT TRUE, SET FALSE;
      GRANT wastepay_customer_read, wastepay_operations_read, wastepay_cashier_read, wastepay_driver_read
        TO wastepay_app_runtime WITH INHERIT FALSE, SET TRUE;
      `
    );
    await execV3('postgres', `CREATE DATABASE ${DB_V3}`);

    // Build exact 68 tables in wastepay_data + synthetic Tenants A, B, and o2w-core
    await execV3(
      DB_V3,
      `
      CREATE SCHEMA wastepay_data AUTHORIZATION wastepay_migration;
      CREATE SCHEMA wastepay_authz AUTHORIZATION wastepay_migration;
      `
    );
    await execV3(DB_V3, readFileSync(SCHEMA_DERIVED, 'utf8'));
    await execV3(DB_V3, readFileSync(path.join(ROOT, 'tests/fixtures/canonical-schema-pg.generated.sql'), 'utf8'));
    await execV3(DB_V3, readFileSync(SCHEMA_DERIVED_ALTERS, 'utf8'));
    const pubTables = await execV3(DB_V3, `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`);
    for (const { tablename } of pubTables.rows) {
      await execV3(DB_V3, `ALTER TABLE public."${tablename}" SET SCHEMA wastepay_data`);
    }
    await execV3(
      DB_V3,
      `
      DROP TABLE wastepay_data."MidtransTransaction";
      ALTER TABLE wastepay_data."User" ADD COLUMN IF NOT EXISTS "customerId" INTEGER;
      CREATE TABLE wastepay_data."_RuteKelurahans" ("A" integer NOT NULL, "B" integer NOT NULL);
      CREATE TABLE wastepay_data."_RuteZonas" ("A" integer NOT NULL, "B" integer NOT NULL);
      CREATE TABLE wastepay_data."_prisma_migrations" (
        id varchar(36) PRIMARY KEY,
        checksum varchar(64) NOT NULL,
        finished_at timestamptz,
        migration_name varchar(255) NOT NULL,
        logs text,
        rolled_back_at timestamptz,
        started_at timestamptz NOT NULL DEFAULT now(),
        applied_steps_count int NOT NULL DEFAULT 0
      );
      `
    );

    // Seed synthetic data for Tenant A, Tenant B, and o2w-core superadmin
    await execV3(
      DB_V3,
      `
      INSERT INTO wastepay_data."Tenant" (id, slug, "namaMitra", status, "updatedAt") VALUES
        ('tenant-a', 'tenant-a', 'Synthetic Mitra A', 'aktif', now()),
        ('tenant-b', 'tenant-b', 'Synthetic Mitra B', 'aktif', now()),
        ('tenant-core', 'o2w-core', 'Core Synthetic', 'aktif', now());

      INSERT INTO wastepay_data."Estate" (id, "tenantId", kode, nama, status, "updatedAt") VALUES
        (1, 'tenant-a', 'EST-A1', 'Estate A1', 'aktif', now()),
        (2, 'tenant-a', 'EST-A2', 'Estate A2', 'aktif', now()),
        (3, 'tenant-b', 'EST-B1', 'Estate B1', 'aktif', now());

      INSERT INTO wastepay_data."House" (id, "tenantId", "estateId", kode, alamat, "updatedAt") VALUES
        (10, 'tenant-a', 1, 'H-A1', 'Block A1', now()),
        (11, 'tenant-a', 2, 'H-A2', 'Block A2', now()),
        (20, 'tenant-b', 3, 'H-B1', 'Block B1', now());

      INSERT INTO wastepay_data."Wilayah" (id, nama, "tenantId", "updatedAt") VALUES
        (1, 'Wilayah A', 'tenant-a', now()),
        (2, 'Wilayah B', 'tenant-b', now());

      INSERT INTO wastepay_data."Pelanggan" (id, "kodePelanggan", nama, "noTelepon", alamat, "houseId", "wilayahId", "tenantId", "updatedAt") VALUES
        (100, 'KA-001', 'Customer A Assigned', '000000100', 'Addr A1', 10, 1, 'tenant-a', now()),
        (101, 'KA-002', 'Customer A Unassigned', '000000101', 'Addr A2', 11, 1, 'tenant-a', now()),
        (200, 'KB-001', 'Customer B Isolated', '000000200', 'Addr B1', 20, 2, 'tenant-b', now());

      INSERT INTO wastepay_data."User" (id, email, password, nama, role, "customerId", aktif, "tenantId", "updatedAt") VALUES
        (1, 'admin-a-synthetic', 'hash-a-admin', 'Admin A', 'admin', NULL, true, 'tenant-a', now()),
        (2, 'driver-a-synthetic', 'hash-a-drv', 'Driver A', 'petugas', NULL, true, 'tenant-a', now()),
        (3, 'kasir-a-synthetic', 'hash-a-ksr', 'Kasir A', 'kasir', NULL, true, 'tenant-a', now()),
        (4, 'ops-a-synthetic', 'hash-a-ops', 'Ops A', 'operasional', NULL, true, 'tenant-a', now()),
        (5, 'cust-a-synthetic', 'hash-a-cust', 'Cust A', 'pelanggan', 100, true, 'tenant-a', now()),
        (6, 'core-synthetic', 'hash-core', 'Core Super', 'superadmin', NULL, true, 'tenant-core', now()),
        (7, 'admin-b-synthetic', 'hash-b-admin', 'Admin B', 'admin', NULL, true, 'tenant-b', now());

      INSERT INTO wastepay_data."TenantMembership" (id, "userId", "tenantId", role, "estateId", aktif, "updatedAt") VALUES
        (1, 1, 'tenant-a', 'admin', NULL, true, now()),
        (2, 2, 'tenant-a', 'petugas', 1, true, now()),
        (3, 3, 'tenant-a', 'kasir', 1, true, now()),
        (4, 4, 'tenant-a', 'operasional', 1, true, now()),
        (5, 5, 'tenant-a', 'pelanggan', NULL, true, now()),
        (7, 7, 'tenant-b', 'admin', NULL, true, now());

      INSERT INTO wastepay_data."Petugas" (id, nama, "noTelepon", "wilayahId", "userId", aktif, "tenantId", "updatedAt") VALUES
        (10, 'Petugas A', '0000-P1', 1, 2, true, 'tenant-a', now()),
        (20, 'Petugas B', '0000-P2', 2, NULL, true, 'tenant-b', now());

      INSERT INTO wastepay_data."Rute" (id, nama, hari, jam, "wilayahId", "petugasId", aktif, "tenantId", "updatedAt") VALUES
        (1, 'Rute A1', 'Senin', '08:00', 1, 10, true, 'tenant-a', now());

      INSERT INTO wastepay_data."Jadwal" (id, hari, jam, "pelangganId", "ruteId", aktif, "tenantId", "updatedAt") VALUES
        (1, 'Senin', '08:00', 100, 1, true, 'tenant-a', now()),
        (2, 'Selasa', '09:00', 101, 1, true, 'tenant-a', now());

      -- Assigned task MUST be within Asia/Jakarta today for driver_task() check, plus an unscheduled/tomorrow task for negative tests
      INSERT INTO wastepay_data."Pengangkutan" (id, tanggal, status, "pelangganId", "petugasId", "jadwalId", "tenantId", "updatedAt") VALUES
        (500, ((date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta') - interval '7 hours') + interval '2 hours'), 'terjadwal', 100, 10, 1, 'tenant-a', now()),
        (501, ((date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta') - interval '7 hours') + interval '2 hours'), 'selesai', 101, 10, 2, 'tenant-a', now());

      INSERT INTO wastepay_data."Tagihan" (id, "noInvoice", bulan, tahun, jumlah, denda, status, "jatuhTempo", "pelangganId", "houseId", "tenantId", "updatedAt") VALUES
        (700, 'INV-A1', 12, 2026, 50000, 0, 'belum_bayar', now() + interval '7 days', 100, 10, 'tenant-a', now()),
        (701, 'INV-A2', 12, 2026, 50000, 0, 'belum_bayar', now() + interval '7 days', 101, 11, 'tenant-a', now()),
        (800, 'INV-B1', 12, 2026, 50000, 0, 'belum_bayar', now() + interval '7 days', 200, 20, 'tenant-b', now());

      INSERT INTO wastepay_data."Pembayaran" (id, jumlah, metode, status, "tagihanId", "pelangganId", "tenantId", "updatedAt") VALUES
        (900, 50000, 'tunai', 'menunggu', 700, 100, 'tenant-a', now()),
        (901, 50000, 'tunai', 'menunggu', 800, 200, 'tenant-b', now());

      -- Legacy tenant_isolation_policy already exists from canonical-schema-pg.generated.sql; grant pre-remediation DML + legacy v2 receipt so Phase 5 exploits reproduce empirically before 01..06 run
      ALTER TABLE wastepay_data."Pelanggan" ENABLE ROW LEVEL SECURITY;
      ALTER TABLE wastepay_data."Pelanggan" FORCE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA wastepay_data, wastepay_authz TO wastepay_app_runtime;
      GRANT SELECT, INSERT ON wastepay_data."Pelanggan" TO wastepay_app_runtime;
      GRANT USAGE ON SEQUENCE wastepay_data."Pelanggan_id_seq" TO wastepay_app_runtime;
      CREATE TABLE wastepay_authz.cutover_receipt (
        policy_version text PRIMARY KEY,
        schema_name text NOT NULL DEFAULT 'wastepay_data'
      );
      INSERT INTO wastepay_authz.cutover_receipt (policy_version, schema_name) VALUES ('p0-managed-readonly-v2', 'wastepay_data');
      GRANT SELECT ON wastepay_authz.cutover_receipt TO wastepay_app_runtime;
      `
    );
  }, 120_000);

  afterEach(async () => {
    vi.unstubAllEnvs();
    while (createdPools.length > 0) {
      await createdPools.pop()!.end().catch(() => {});
    }
  });

  afterAll(async () => {
    if (v3Cluster) await v3Cluster.stop();
  });

  it('reproduces pre-remediation Phase 5 exploits separately before running 01..06 remediation SQL', async () => {
    // 1) Pre-remediation exploit reproduction (NOT counted as enforcement)
    const runtime = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'app_runtime_login', database: DB_V3 });
    await runtime.connect();
    try {
      // P0-01 repro: legacy tenant_isolation_policy leaks both Tenant A & B when tenant ctx unset
      const leaked = await runtime.query(`SELECT "kodePelanggan" FROM wastepay_data."Pelanggan" ORDER BY id`);
      expect(leaked.rows.map((r) => r.kodePelanggan)).toEqual(['KA-001', 'KA-002', 'KB-001']);

      // P0-02 repro: SET default_transaction_read_only=off permits INSERT when DML grant exists
      await runtime.query(`BEGIN`);
      await runtime.query(`SET LOCAL default_transaction_read_only = off`);
      await runtime.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await runtime.query(`INSERT INTO wastepay_data."Pelanggan" (id, "kodePelanggan", nama, "noTelepon", alamat, "tenantId", "updatedAt") VALUES (999, 'EXPLOIT', 'Exploit', '0', 'X', 'tenant-a', now())`);
      await runtime.query(`ROLLBACK`);

      // P0-03 repro: SET LOCAL ROLE fails under PG 18 SET FALSE
      await runtime.query(`BEGIN`);
      await expect(runtime.query(`SET LOCAL ROLE wastepay_driver_read`)).rejects.toThrow(/permission denied/i);
      await runtime.query(`ROLLBACK`);

      // Attestation v3 rejects pre-remediation DB
      expect((await runtime.query(MANAGED_READONLY_V3_ATTESTATION_SQL, ['wastepay_app_runtime'])).rows[0].safe).toBe(false);
    } finally {
      await runtime.end();
    }

    // 2) Execute local remediation SQL package 00 -> 01 -> 02 -> 03 -> 04 -> 05 -> 06
    const remDir = path.join(ROOT, 'docs/security/p0/local-remediation');
    const preflightRes = await execV3(DB_V3, readFileSync(path.join(remDir, '00_PREFLIGHT_VERIFY.sql'), 'utf8'));
    expect(Array.isArray(preflightRes)).toBe(true);

    const conn = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'postgres', database: DB_V3 });
    await conn.connect();
    try {
      await conn.query(`SET wastepay.local_remediation = 'local-only-p0'`);
      await conn.query(`SET wastepay.local_disposable_db = 'local-test-only'`);
      for (const file of [
        '01_P0_01_RLS_POLICY_REMEDIATION.sql',
        '02_P0_02_READONLY_ACL_REMEDIATION.sql',
        '03_P0_03_ROLE_MEMBERSHIP_REMEDIATION.sql',
        '04_P0_04_RECEIPT_PROTECTION.sql',
        '05_P0_05_FUNCTION_DEFAULT_ACL.sql',
      ]) {
        await conn.query(readFileSync(path.join(remDir, file), 'utf8'));
      }
      const post = await conn.query(readFileSync(path.join(remDir, '06_POSTFLIGHT_VERIFY.sql'), 'utf8'));
      const last = Array.isArray(post) ? post[post.length - 1] : post;
      expect(last.rows[0].status).toBe('POSTFLIGHT_OK');
    } finally {
      await conn.end();
    }

    // 3) Verify positive baseline for all 5 groups & scoped readers after remediation
    stubManagedV3();
    for (const [login, grp] of [
      ['app_runtime_login', 'wastepay_app_runtime'],
      ['app_identity_login', 'wastepay_identity'],
      ['app_admin_login', 'wastepay_admin'],
      ['app_core_login', 'wastepay_core'],
      ['app_worker_login', 'wastepay_worker'],
    ] as const) {
      const pool = createPgPool(v3SocketUrl(login), 2, grp);
      createdPools.push(pool);
      const r = await pool.query(`SELECT current_setting('search_path') AS sp`);
      expect(r.rows[0].sp).toBe('pg_catalog,wastepay_data,pg_temp');
    }
  }, 60_000);

  it('passes all 26 mandatory adversarial scenarios with restore & positive-path verification', async () => {
    expect(await attestAs('app_runtime_login', 'wastepay_app_runtime')).toBe(true);

    async function assertViolationRejected(
      breakSql: string,
      restoreSql: string,
      extraDeniedCheck?: () => Promise<void>
    ) {
      await execV3(DB_V3, breakSql);
      try {
        expect(await attestAs('app_runtime_login', 'wastepay_app_runtime')).toBe(false);
        if (extraDeniedCheck) await extraDeniedCheck();
      } finally {
        await execV3(DB_V3, restoreSql);
      }
      expect(await attestAs('app_runtime_login', 'wastepay_app_runtime')).toBe(true);
    }

    // Scenario 1: Legacy permissive RLS policy
    await assertViolationRejected(
      `CREATE POLICY tenant_isolation_policy ON wastepay_data."Pelanggan" FOR ALL TO wastepay_app_runtime USING (true)`,
      `DROP POLICY tenant_isolation_policy ON wastepay_data."Pelanggan"`
    );

    // Scenario 2: Unexpected policy expression (dual allow+gate weakened expression without actor_role())
    await assertViolationRejected(
      `ALTER POLICY wp_customer_read_allow ON wastepay_data."Pelanggan" USING ("tenantId" IS NOT NULL);
       ALTER POLICY wp_customer_read_gate ON wastepay_data."Pelanggan" USING ("tenantId" IS NOT NULL);`,
      `ALTER POLICY wp_customer_read_allow ON wastepay_data."Pelanggan" USING (wastepay_authz.actor_role()='pelanggan' AND id=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_pelanggan(id::text));
       ALTER POLICY wp_customer_read_gate ON wastepay_data."Pelanggan" USING (wastepay_authz.actor_role()='pelanggan' AND id=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_pelanggan(id::text));`
    );

    // Scenario 2b & 2c: Tautology ('OR true'), extra wp_* policy on uncovered table, and rogue policy on wastepay_authz.cutover_receipt
    await assertViolationRejected(
      `ALTER POLICY wp_customer_read_allow ON wastepay_data."Pelanggan" USING (wastepay_authz.actor_role()='pelanggan' OR true);
       ALTER POLICY wp_customer_read_gate ON wastepay_data."Pelanggan" USING (wastepay_authz.actor_role()='pelanggan' OR true);`,
      `ALTER POLICY wp_customer_read_allow ON wastepay_data."Pelanggan" USING (wastepay_authz.actor_role()='pelanggan' AND id=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_pelanggan(id::text));
       ALTER POLICY wp_customer_read_gate ON wastepay_data."Pelanggan" USING (wastepay_authz.actor_role()='pelanggan' AND id=wastepay_authz.context_int('app.actor_customer_id') AND wastepay_authz.row_pelanggan(id::text));`
    );
    await assertViolationRejected(
      `CREATE POLICY wp_rogue_allow ON wastepay_data."AuditLog" FOR SELECT TO wastepay_app_runtime USING (1 = 1);
       CREATE POLICY wp_rogue_gate ON wastepay_data."AuditLog" AS RESTRICTIVE FOR SELECT TO wastepay_app_runtime USING (1 = 1);`,
      `DROP POLICY wp_rogue_gate ON wastepay_data."AuditLog";
       DROP POLICY wp_rogue_allow ON wastepay_data."AuditLog";`
    );
    await assertViolationRejected(
      `CREATE POLICY wp_rogue_authz ON wastepay_authz.cutover_receipt FOR ALL TO wastepay_app_runtime USING (true) WITH CHECK (true)`,
      `DROP POLICY wp_rogue_authz ON wastepay_authz.cutover_receipt`
    );

    // Scenario 3: Missing expected policy (drop wp_driver_read_gate)
    await assertViolationRejected(
      `DROP POLICY wp_driver_read_gate ON wastepay_data."Pelanggan"`,
      `CREATE POLICY wp_driver_read_gate ON wastepay_data."Pelanggan" AS RESTRICTIVE FOR SELECT TO wastepay_driver_read USING (wastepay_authz.actor_role()='petugas' AND wastepay_authz.driver_task(NULL,id) AND wastepay_authz.row_pelanggan(id::text))`
    );

    // Scenario 4: Unexpected policy role (granting PUBLIC on a policy)
    await assertViolationRejected(
      `CREATE POLICY wp_rogue_pub ON wastepay_data."AuditLog" FOR SELECT TO PUBLIC USING (false)`,
      `DROP POLICY wp_rogue_pub ON wastepay_data."AuditLog"`
    );

    // Scenario 5: Disabled RLS
    await assertViolationRejected(
      `ALTER TABLE wastepay_data."Tagihan" DISABLE ROW LEVEL SECURITY`,
      `ALTER TABLE wastepay_data."Tagihan" ENABLE ROW LEVEL SECURITY`
    );

    // Scenario 6: Disabled FORCE RLS
    await assertViolationRejected(
      `ALTER TABLE wastepay_data."Tagihan" NO FORCE ROW LEVEL SECURITY`,
      `ALTER TABLE wastepay_data."Tagihan" FORCE ROW LEVEL SECURITY`
    );

    // Scenario 7: Wrong table owner
    await assertViolationRejected(
      `ALTER TABLE wastepay_data."Tagihan" OWNER TO postgres`,
      `ALTER TABLE wastepay_data."Tagihan" OWNER TO wastepay_migration`
    );

    // Scenario 8: Unexpected table identity
    await assertViolationRejected(
      `CREATE TABLE wastepay_data."RogueShadow" (id int);
       ALTER TABLE wastepay_data."RogueShadow" OWNER TO wastepay_migration;
       ALTER TABLE wastepay_data."RogueShadow" ENABLE ROW LEVEL SECURITY;
       ALTER TABLE wastepay_data."RogueShadow" FORCE ROW LEVEL SECURITY;`,
      `DROP TABLE wastepay_data."RogueShadow"`
    );

    // Scenario 9: Excessive DML grant (INSERT + sequence USAGE)
    await assertViolationRejected(
      `GRANT INSERT ON wastepay_data."Pelanggan" TO wastepay_app_runtime`,
      `REVOKE INSERT ON wastepay_data."Pelanggan" FROM wastepay_app_runtime`
    );

    // Scenario 10: Excessive column grant (User.password + Pelanggan.noTelepon to driver + UPDATE column grant)
    await assertViolationRejected(
      `GRANT SELECT (password) ON wastepay_data."User" TO wastepay_app_runtime`,
      `REVOKE SELECT (password) ON wastepay_data."User" FROM wastepay_app_runtime`
    );
    await assertViolationRejected(
      `GRANT SELECT ("noTelepon") ON wastepay_data."Pelanggan" TO wastepay_driver_read`,
      `REVOKE SELECT ("noTelepon") ON wastepay_data."Pelanggan" FROM wastepay_driver_read`
    );
    await assertViolationRejected(
      `GRANT SELECT ("noTelepon") ON wastepay_data."Pelanggan" TO wastepay_operations_read`,
      `REVOKE SELECT ("noTelepon") ON wastepay_data."Pelanggan" FROM wastepay_operations_read`
    );
    await assertViolationRejected(
      `GRANT SELECT (password) ON wastepay_data."User" TO wastepay_admin`,
      `REVOKE SELECT (password) ON wastepay_data."User" FROM wastepay_admin`
    );
    await assertViolationRejected(
      `GRANT UPDATE (nama) ON wastepay_data."Pelanggan" TO wastepay_app_runtime`,
      `REVOKE UPDATE (nama) ON wastepay_data."Pelanggan" FROM wastepay_app_runtime`
    );

    // Scenario 11: Inherited AND non-inherited SET TRUE mutation privilege + SET table-owner escalation
    await assertViolationRejected(
      `GRANT INSERT ON wastepay_data."Pelanggan" TO wastepay_writer_rogue;
       GRANT wastepay_writer_rogue TO app_runtime_login WITH INHERIT TRUE;`,
      `REVOKE wastepay_writer_rogue FROM app_runtime_login;
       REVOKE INSERT ON wastepay_data."Pelanggan" FROM wastepay_writer_rogue;`
    );
    await assertViolationRejected(
      `GRANT INSERT ON wastepay_data."Pelanggan" TO wastepay_writer_rogue;
       GRANT wastepay_writer_rogue TO app_runtime_login WITH INHERIT FALSE, SET TRUE;`,
      `REVOKE wastepay_writer_rogue FROM app_runtime_login;
       REVOKE INSERT ON wastepay_data."Pelanggan" FROM wastepay_writer_rogue;`
    );
    await assertViolationRejected(
      `CREATE TABLE public.rogue_owned (id int);
       ALTER TABLE public.rogue_owned OWNER TO wastepay_driver_read;`,
      `DROP TABLE public.rogue_owned`
    );

    // Scenario 12: Read-only session override still blocked by revoked DML privileges (42501)
    const appC = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'app_runtime_login', database: DB_V3 });
    await appC.connect();
    try {
      await appC.query(`SET default_transaction_read_only = off`);
      await expect(appC.query(`INSERT INTO wastepay_data."Pelanggan" ("kodePelanggan", nama, "noTelepon", alamat, "tenantId", "updatedAt") VALUES ('X', 'X', '0', 'X', 'tenant-a', now())`)).rejects.toThrow(/permission denied/i);
      await expect(appC.query(`UPDATE wastepay_data."Pelanggan" SET nama = 'Hacked'`)).rejects.toThrow(/permission denied/i);
      await expect(appC.query(`DELETE FROM wastepay_data."Pelanggan"`)).rejects.toThrow(/permission denied/i);
      await expect(appC.query(`TRUNCATE wastepay_data."Pelanggan"`)).rejects.toThrow(/permission denied/i);
      await expect(appC.query(`MERGE INTO wastepay_data."Pelanggan" t USING (SELECT 100 AS id) s ON t.id = s.id WHEN MATCHED THEN UPDATE SET nama = 'M'`)).rejects.toThrow(/permission denied/i);
      await expect(appC.query(`CREATE TABLE wastepay_data."SneakyDdl" (id int)`)).rejects.toThrow(/permission denied/i);

      // Scenario 13: Unauthorized SET ROLE denied + cross-group SET grant rejected by attestation
      await appC.query(`BEGIN`);
      await expect(appC.query(`SET LOCAL ROLE wastepay_migration`)).rejects.toThrow(/permission denied/i);
      await appC.query(`ROLLBACK`);
      await appC.query(`BEGIN`);
      await expect(appC.query(`SET LOCAL ROLE wastepay_authorizer`)).rejects.toThrow(/permission denied/i);
      await appC.query(`ROLLBACK`);
      await appC.query(`BEGIN`);
      await expect(appC.query(`SET LOCAL ROLE wastepay_core`)).rejects.toThrow(/permission denied/i);
      await appC.query(`ROLLBACK`);

      await assertViolationRejected(
        `GRANT wastepay_core TO app_runtime_login WITH INHERIT FALSE, SET TRUE`,
        `REVOKE wastepay_core FROM app_runtime_login`
      );

      // Scenario 14: Unauthorized receipt mutation denied + receipt write grant rejected by attestation
      await expect(appC.query(`INSERT INTO wastepay_authz.cutover_receipt (policy_version, schema_name) VALUES ('forged', 'wastepay_data')`)).rejects.toThrow(/permission denied/i);
      await expect(appC.query(`UPDATE wastepay_authz.cutover_receipt SET policy_version = 'forged'`)).rejects.toThrow(/permission denied/i);
      await expect(appC.query(`DELETE FROM wastepay_authz.cutover_receipt`)).rejects.toThrow(/permission denied/i);

      await assertViolationRejected(
        `GRANT INSERT ON wastepay_authz.cutover_receipt TO wastepay_migration`,
        `REVOKE INSERT ON wastepay_authz.cutover_receipt FROM wastepay_migration`
      );

      // Scenario 15: Forged or stale receipt (p0-managed-readonly-v2 rejected by v3)
      await assertViolationRejected(
        `ALTER TABLE wastepay_authz.cutover_receipt DROP CONSTRAINT cutover_receipt_policy_version_check;
         UPDATE wastepay_authz.cutover_receipt SET policy_version = 'p0-managed-readonly-v2';`,
        `UPDATE wastepay_authz.cutover_receipt SET policy_version = 'p0-managed-readonly-v3';
         ALTER TABLE wastepay_authz.cutover_receipt ADD CONSTRAINT cutover_receipt_policy_version_check CHECK (policy_version = 'p0-managed-readonly-v3');`
      );

      // Scenario 16: Unsafe SECURITY DEFINER / public SECURITY INVOKER / unallowlisted wastepay_authz function & extra wastepay_authz relation
      await assertViolationRejected(
        `CREATE FUNCTION wastepay_data.rogue_fn() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$`,
        `DROP FUNCTION wastepay_data.rogue_fn()`
      );
      await assertViolationRejected(
        `CREATE FUNCTION public.rogue_invoker_fn() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$`,
        `DROP FUNCTION public.rogue_invoker_fn()`
      );
      await assertViolationRejected(
        `CREATE TABLE wastepay_authz.rogue_shadow (id int)`,
        `DROP TABLE wastepay_authz.rogue_shadow`
      );
      await assertViolationRejected(
        `ALTER FUNCTION wastepay_authz.actor_role() RESET search_path`,
        `ALTER FUNCTION wastepay_authz.actor_role() SET search_path = pg_catalog`
      );

      // Scenario 17: Unexpected PUBLIC EXECUTE
      await assertViolationRejected(
        `GRANT EXECUTE ON FUNCTION wastepay_authz.actor_role() TO PUBLIC`,
        `REVOKE EXECUTE ON FUNCTION wastepay_authz.actor_role() FROM PUBLIC`
      );

      // Scenario 18: Unsafe default ACL (schema-scoped AND global provider-role defaclnamespace = 0)
      await assertViolationRejected(
        `ALTER DEFAULT PRIVILEGES FOR ROLE wastepay_migration IN SCHEMA wastepay_data GRANT SELECT, INSERT ON TABLES TO PUBLIC`,
        `ALTER DEFAULT PRIVILEGES FOR ROLE wastepay_migration IN SCHEMA wastepay_data REVOKE ALL ON TABLES FROM PUBLIC`
      );
      await assertViolationRejected(
        `ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT SELECT ON TABLES TO wastepay_app_runtime`,
        `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE SELECT ON TABLES FROM wastepay_app_runtime`
      );

      // Scenario 19: Unauthorized schema CREATE
      await assertViolationRejected(
        `GRANT CREATE ON SCHEMA wastepay_data TO wastepay_app_runtime`,
        `REVOKE CREATE ON SCHEMA wastepay_data FROM wastepay_app_runtime`
      );
      await assertViolationRejected(
        `GRANT CREATE ON SCHEMA wastepay_authz TO wastepay_migration`,
        `REVOKE CREATE ON SCHEMA wastepay_authz FROM wastepay_migration`
      );
      await assertViolationRejected(
        `GRANT CREATE ON SCHEMA wastepay_authz TO wastepay_driver_read`,
        `REVOKE CREATE ON SCHEMA wastepay_authz FROM wastepay_driver_read`
      );

      // Scenarios 20-26: Real behavioral tenant isolation, actor binding, driver assignment, sensitive columns, pool cleanup & maxUses drift
      // Scenario 21: Missing tenant context -> 0 rows
      expect((await appC.query(`SELECT id FROM wastepay_data."Pelanggan"`)).rows).toEqual([]);

      // Scenario 20: Cross-tenant SELECT -> Tenant A sees ONLY Tenant A, 0 Tenant B
      await appC.query(`BEGIN`);
      await appC.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await appC.query(`SELECT set_config('app.actor_user_id', '1', true)`);
      await appC.query(`SELECT set_config('app.actor_role', 'admin', true)`);
      const tenantARows = await appC.query(`SELECT id, "tenantId" FROM wastepay_data."Pelanggan" ORDER BY id`);
      expect(tenantARows.rows.map((r) => r.id)).toEqual([100, 101]);
      await appC.query(`COMMIT`);

      // Scenario 22: Forged tenant/actor context (user 3 is kasir, not admin; user 7 is tenant-b)
      await appC.query(`BEGIN`);
      await appC.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await appC.query(`SELECT set_config('app.actor_user_id', '3', true)`);
      await appC.query(`SELECT set_config('app.actor_role', 'admin', true)`);
      expect((await appC.query(`SELECT id FROM wastepay_data."Pelanggan"`)).rows).toEqual([]);
      await appC.query(`SELECT set_config('app.actor_user_id', '7', true)`);
      expect((await appC.query(`SELECT id FROM wastepay_data."Pelanggan"`)).rows).toEqual([]);
      await appC.query(`COMMIT`);

      // Scenario 23: Wrong actor role (driver role using actor_role='admin' -> 0 rows; ops blocked on Pembayaran)
      await appC.query(`BEGIN`);
      await appC.query(`SET LOCAL ROLE wastepay_driver_read`);
      await appC.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await appC.query(`SELECT set_config('app.actor_user_id', '1', true)`);
      await appC.query(`SELECT set_config('app.current_estate_id', '1', true)`);
      await appC.query(`SELECT set_config('app.actor_role', 'admin', true)`);
      expect((await appC.query(`SELECT id FROM wastepay_data."Pelanggan"`)).rows).toEqual([]);
      await appC.query(`ROLLBACK`);

      await appC.query(`BEGIN`);
      await appC.query(`SET LOCAL ROLE wastepay_operations_read`);
      await expect(appC.query(`SELECT id FROM wastepay_data."Pembayaran"`)).rejects.toThrow(/permission denied/i);
      await appC.query(`ROLLBACK`);

      // Scenario 24: Driver access strictly scoped to assigned scheduled today pickup in own estate (id=100 & task=500 only; NOT id=101/200 or task=501)
      await appC.query(`BEGIN`);
      await appC.query(`SET LOCAL ROLE wastepay_driver_read`);
      await appC.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await appC.query(`SELECT set_config('app.actor_user_id', '2', true)`);
      await appC.query(`SELECT set_config('app.current_estate_id', '1', true)`);
      await appC.query(`SELECT set_config('app.actor_role', 'petugas', true)`);
      const driverPel = await appC.query(`SELECT id, nama FROM wastepay_data."Pelanggan" ORDER BY id`);
      expect(driverPel.rows.map((r) => r.id)).toEqual([100]);
      const driverTasks = await appC.query(`SELECT id FROM wastepay_data."Pengangkutan" ORDER BY id`);
      expect(driverTasks.rows.map((r) => r.id)).toEqual([500]);
      // Scenario 25: Sensitive customer column access denied for driver & cashier & runtime
      await expect(appC.query(`SELECT "noTelepon" FROM wastepay_data."Pelanggan"`)).rejects.toThrow(/permission denied/i);
      await appC.query(`ROLLBACK`);

      await appC.query(`BEGIN`);
      await appC.query(`SET LOCAL ROLE wastepay_cashier_read`);
      await appC.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await appC.query(`SELECT set_config('app.actor_user_id', '3', true)`);
      await appC.query(`SELECT set_config('app.current_estate_id', '1', true)`);
      await appC.query(`SELECT set_config('app.actor_role', 'kasir', true)`);
      expect((await appC.query(`SELECT id FROM wastepay_data."Pelanggan"`)).rows.map((r) => r.id)).toEqual([100]);
      await expect(appC.query(`SELECT "noTelepon" FROM wastepay_data."Pelanggan"`)).rejects.toThrow(/permission denied/i);
      await appC.query(`ROLLBACK`);

      // Positive-path customer & core superadmin check
      await appC.query(`BEGIN`);
      await appC.query(`SET LOCAL ROLE wastepay_customer_read`);
      await appC.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await appC.query(`SELECT set_config('app.actor_user_id', '5', true)`);
      await appC.query(`SELECT set_config('app.actor_customer_id', '100', true)`);
      await appC.query(`SELECT set_config('app.actor_role', 'pelanggan', true)`);
      expect((await appC.query(`SELECT id FROM wastepay_data."Tagihan"`)).rows.map((r) => r.id)).toEqual([700]);
      await appC.query(`COMMIT`);
    } finally {
      await appC.end();
    }

    // Scenario 26: Connection-pool context leakage across COMMIT, ROLLBACK, exception, and drift re-verification
    stubManagedV3();
    const pool = createPgPool(v3SocketUrl('app_runtime_login'), 1, 'wastepay_app_runtime');
    createdPools.push(pool);
    const pc1 = await pool.connect();
    try {
      await pc1.query(`BEGIN`);
      await pc1.query(`SELECT set_config('app.current_tenant_id', 'tenant-a', true)`);
      await pc1.query(`SET LOCAL ROLE wastepay_driver_read`);
      await expect(pc1.query(`SELECT nonexistent_column FROM wastepay_data."Pelanggan"`)).rejects.toThrow();
      await pc1.query(`ROLLBACK`);
    } finally {
      pc1.release();
    }
    const pc2 = await pool.connect();
    try {
      const ctxRes = await pc2.query(`SELECT current_user AS cu, current_setting('app.current_tenant_id', true) AS tid`);
      expect(ctxRes.rows[0].cu).toBe('app_runtime_login');
      expect(ctxRes.rows[0].tid ?? '').toBe('');
      expect((await pc2.query(`SELECT id FROM wastepay_data."Pelanggan"`)).rows).toEqual([]);
    } finally {
      pc2.release();
    }

    // Positive-path identity & core superadmin checks
    const coreC = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'app_core_login', database: DB_V3 });
    await coreC.connect();
    try {
      await coreC.query(`BEGIN`);
      await coreC.query(`SELECT set_config('app.current_tenant_id', 'tenant-core', true)`);
      await coreC.query(`SELECT set_config('app.actor_user_id', '6', true)`);
      await coreC.query(`SELECT set_config('app.actor_role', 'superadmin', true)`);
      const coreTenants = await coreC.query(`SELECT id FROM wastepay_data."Tenant" ORDER BY id`);
      expect(coreTenants.rows.map((r) => r.id)).toEqual(['tenant-a', 'tenant-b', 'tenant-core']);
      await coreC.query(`COMMIT`);
    } finally {
      await coreC.end();
    }

    const idC = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'app_identity_login', database: DB_V3 });
    await idC.connect();
    try {
      const users = await idC.query(`SELECT id, email, role FROM wastepay_data."User" WHERE id = 1`);
      expect(users.rows).toHaveLength(1);
      // wastepay_identity is scoped solely to login verification (never business tables or mutations)
      await expect(idC.query(`SELECT * FROM wastepay_data."Pelanggan"`)).rejects.toThrow(/permission denied/i);
      await expect(idC.query(`SELECT * FROM wastepay_data."Tagihan"`)).rejects.toThrow(/permission denied/i);
      await expect(idC.query(`UPDATE wastepay_data."User" SET password = 'x' WHERE id = 1`)).rejects.toThrow(/permission denied/i);
      // app_runtime_login has zero access to User or User.password
      const rtCheck = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'app_runtime_login', database: DB_V3 });
      await rtCheck.connect();
      try {
        await expect(rtCheck.query(`SELECT password FROM wastepay_data."User"`)).rejects.toThrow(/permission denied/i);
      } finally {
        await rtCheck.end();
      }
    } finally {
      await idC.end();
    }

    // Scenario 26b: Mid-pool drift + maxUses=25 recycle triggers fresh verify() rejection even when bounded revalidation window is wider
    const driftPool = createPgPool(v3SocketUrl('app_runtime_login'), 1, 'wastepay_app_runtime', {
      revalidateCheckouts: 30,
      revalidateMs: 60000,
    });
    createdPools.push(driftPool);
    expect((await driftPool.query('SELECT 1 AS ok')).rows[0].ok).toBe(1);
    await execV3(DB_V3, `GRANT INSERT ON wastepay_data."Pelanggan" TO wastepay_app_runtime`);
    try {
      for (let i = 2; i <= 25; i++) {
        await driftPool.query('SELECT 1 AS ok');
      }
      await expect(driftPool.query('SELECT 1 AS ok')).rejects.toThrow('Restricted database attestation failed');
    } finally {
      await execV3(DB_V3, `REVOKE INSERT ON wastepay_data."Pelanggan" FROM wastepay_app_runtime`);
    }
  }, 90_000);

  it('enforces bounded checkout revalidation, permanent drift quarantine, concurrent failure isolation, restart recovery, and server-side statement_timeout', async () => {
    stubManagedV3();

    // 1. Role revocation after successful attestation triggers quarantine within bounded checkout limit (<= 5)
    const revPool = createPgPool(v3SocketUrl('app_runtime_login'), 2, 'wastepay_app_runtime');
    createdPools.push(revPool);
    expect((await revPool.query('SELECT 1 AS ok')).rows[0].ok).toBe(1);
    await execV3(DB_V3, `REVOKE wastepay_app_runtime FROM app_runtime_login`);
    let sawRevokeReject = false;
    try {
      for (let i = 0; i < 6; i++) {
        try {
          await revPool.query('SELECT 1');
        } catch (err) {
          expect((err as Error).message).toBe('Restricted database attestation failed');
          sawRevokeReject = true;
          break;
        }
      }
      expect(sawRevokeReject).toBe(true);
    } finally {
      await execV3(DB_V3, `GRANT wastepay_app_runtime TO app_runtime_login WITH INHERIT TRUE, SET FALSE, ADMIN FALSE`);
    }
    // Quarantined pool stays permanently locked even after underlying grant is restored
    await expect(revPool.query('SELECT 1')).rejects.toThrow('Restricted database attestation failed');

    // 2. RLS disabled on a previously attested connection (revalidateCheckouts: 1 = zero inter-checkout window)
    const rlsPool = createPgPool(v3SocketUrl('app_runtime_login'), 1, 'wastepay_app_runtime', { revalidateCheckouts: 1 });
    createdPools.push(rlsPool);
    expect((await rlsPool.query('SELECT 1 AS ok')).rows[0].ok).toBe(1);
    await execV3(DB_V3, `ALTER TABLE wastepay_data."Tagihan" DISABLE ROW LEVEL SECURITY`);
    try {
      await expect(rlsPool.query('SELECT 1')).rejects.toThrow('Restricted database attestation failed');
    } finally {
      await execV3(DB_V3, `ALTER TABLE wastepay_data."Tagihan" ENABLE ROW LEVEL SECURITY`);
    }

    // 3. Receipt modification during reuse (bounded checkouts: 1) + concurrent pending request failure isolation
    const concPool = createPgPool(v3SocketUrl('app_runtime_login'), 2, 'wastepay_app_runtime', { revalidateCheckouts: 1 });
    createdPools.push(concPool);
    expect((await concPool.query('SELECT 1 AS ok')).rows[0].ok).toBe(1);
    await execV3(
      DB_V3,
      `ALTER TABLE wastepay_authz.cutover_receipt DROP CONSTRAINT cutover_receipt_policy_version_check;
       UPDATE wastepay_authz.cutover_receipt SET policy_version = 'p0-managed-readonly-v2';`
    );
    try {
      const concurrentResults = await Promise.allSettled(
        Array.from({ length: 6 }, () => concPool.query('SELECT 1'))
      );
      expect(concurrentResults.every((r) => r.status === 'rejected')).toBe(true);
      for (const r of concurrentResults) {
        if (r.status === 'rejected') {
          expect((r.reason as Error).message).toBe('Restricted database attestation failed');
        }
      }
    } finally {
      await execV3(
        DB_V3,
        `UPDATE wastepay_authz.cutover_receipt SET policy_version = 'p0-managed-readonly-v3';
         ALTER TABLE wastepay_authz.cutover_receipt ADD CONSTRAINT cutover_receipt_policy_version_check CHECK (policy_version = 'p0-managed-readonly-v3');`
      );
    }

    // 4. Server-side role ALTER ROLE statement_timeout survives even without startup options (transaction pooler parity check)
    const rawNoOpt = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'app_runtime_login', database: DB_V3 });
    await rawNoOpt.connect();
    try {
      const toRes = await rawNoOpt.query(`SHOW statement_timeout`);
      expect(toRes.rows[0].statement_timeout).toBe('10s');
    } finally {
      await rawNoOpt.end();
    }

    // 5. Ambient PGHOST/PGUSER fallback blocked immediately when connection string is missing (zero DNS/socket dial)
    vi.stubEnv('PGHOST', v3Cluster.socketDir);
    vi.stubEnv('PGUSER', 'postgres');
    const missingPool = createPgPool(undefined, 1, 'wastepay_app_runtime');
    createdPools.push(missingPool);
    await expect(missingPool.query('SELECT 1')).rejects.toThrow('Restricted database attestation failed');

    // 6. Connection termination recovery (simulated backend drop on healthy pool): next checkout re-establishes and re-attests cleanly
    const restartPool = createPgPool(v3SocketUrl('app_runtime_login'), 1, 'wastepay_app_runtime');
    createdPools.push(restartPool);
    const pidRes = await restartPool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    await execV3(DB_V3, `SELECT pg_terminate_backend(${Number(pidRes.rows[0].pid)})`);
    await new Promise((r) => setTimeout(r, 30));
    expect((await restartPool.query('SELECT 1 AS recovered')).rows[0].recovered).toBe(1);
  }, 60_000);

  it('enforces 90_CONTAINMENT_ROLLBACK fail-closed without restoring tenant_isolation_policy', async () => {
    stubManagedV3();
    const remDir = path.join(ROOT, 'docs/security/p0/local-remediation');
    const rbConn = new pg.Client({ host: v3Cluster.socketDir, port: v3Cluster.port, user: 'postgres', database: DB_V3 });
    await rbConn.connect();
    try {
      await rbConn.query(`SET wastepay.local_remediation = 'local-only-p0'`);
      await rbConn.query(readFileSync(path.join(remDir, '90_CONTAINMENT_ROLLBACK.sql'), 'utf8'));
    } finally {
      await rbConn.end();
    }
    await expect(attestAs('app_runtime_login', 'wastepay_app_runtime')).rejects.toThrow(/permission denied/i);
    const blockedPool = createPgPool(v3SocketUrl('app_runtime_login'), 1, 'wastepay_app_runtime');
    createdPools.push(blockedPool);
    await expect(blockedPool.query('SELECT 1')).rejects.toThrow('Restricted database attestation failed');
    const polCheck = await execV3(DB_V3, `SELECT count(*) AS cnt FROM pg_policies WHERE schemaname = 'wastepay_data' AND policyname = 'tenant_isolation_policy'`);
    expect(Number(polCheck.rows[0].cnt)).toBe(0);
  }, 60_000);
});
