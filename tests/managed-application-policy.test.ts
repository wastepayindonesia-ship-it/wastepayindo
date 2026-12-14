import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  poolConfigs: [] as Array<Record<string, unknown>>,
  prismaPgCalls: [] as Array<{ pool: unknown; options: unknown }>,
  prismaTransaction: vi.fn(),
  prismaQueryRaw: vi.fn(),
  withTenantRequest: vi.fn(),
  headersGet: vi.fn(async () => new Headers()),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock('pg', () => ({
  Pool: class MockPool {
    constructor(config: Record<string, unknown>) {
      mocks.poolConfigs.push(config);
    }
    on() {
      return this;
    }
  },
}));

vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class MockPrismaPg {
    constructor(pool: unknown, options?: unknown) {
      mocks.prismaPgCalls.push({ pool, options });
    }
  },
}));

vi.mock('@prisma/client', () => ({
  PrismaClient: class MockPrismaClient {
    $transaction = mocks.prismaTransaction;
    $queryRaw = mocks.prismaQueryRaw;
  },
  Prisma: {
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
      sql: strings.join('?'),
      values,
    }),
    TransactionIsolationLevel: { ReadCommitted: 'ReadCommitted' },
  },
}));

vi.mock('@/lib/auth', () => ({
  verifySessionToken: mocks.auth,
  getSession: vi.fn(async () => null),
}));

vi.mock('next/headers', () => ({
  headers: mocks.headersGet,
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

vi.mock('@/lib/tenant/authorized-request', () => ({
  withTenantRequest: mocks.withTenantRequest,
}));

import {
  applicationDatabaseSchema,
  expectedReadOnlyReceipt,
  isManagedReadOnlyDatabasePolicy,
  isReadOnlyDatabasePolicy,
} from '../src/lib/db/policy';
import {
  MANAGED_READONLY_ATTESTATION_SQL,
  READONLY_ATTESTATION_SQL,
} from '../src/lib/db/read-only-attestation.mjs';
import {
  DatabaseCredentialError,
  __resetDbClients,
  getCredentialMode,
  getRuntimePrisma,
  resolveRoleDatabaseUrl,
} from '../src/lib/db/clients';
import {
  isApprovedReadOnlyDeployment,
  isRestrictedAuditDeployment,
  readOnlyRequestAllowed,
} from '../src/lib/deployment-access';
import { createPgPool } from '../src/lib/pg-pool';
import { __resetSchemaReadinessCache, checkSchemaReadiness } from '../src/lib/db-patch';
import { withAuthorizedTenant } from '../src/lib/tenant/rls-client';
import { getTenantDb } from '../src/lib/tenant/db-manager';
import { sendBlastWaWithRouting } from '../src/lib/data-kontrol-service';
import { proxy } from '../src/proxy';
import { POST as recordPaymentPost } from '../src/app/api/pembayaran/route';
import DriverWorkspacePage from '../src/app/driver/page';
import CashierWorkspacePage from '../src/app/kasir/page';

function collectElements(node: unknown, predicate: (el: { type: unknown; props: Record<string, unknown> }) => boolean): Array<{ type: unknown; props: Record<string, unknown> }> {
  const found: Array<{ type: unknown; props: Record<string, unknown> }> = [];
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const child of node) found.push(...collectElements(child, predicate));
    return found;
  }
  const el = node as { type?: unknown; props?: Record<string, unknown> };
  if ('type' in el && el.props && typeof el.props === 'object') {
    if (predicate({ type: el.type, props: el.props })) found.push({ type: el.type, props: el.props });
    if ('children' in el.props) found.push(...collectElements(el.props.children, predicate));
  }
  return found;
}

function textContent(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) return node.map(textContent).join(' ');
  const el = node as { props?: { children?: unknown } };
  return el.props && 'children' in el.props ? textContent(el.props.children) : '';
}

function stubApprovedManagedReadOnly() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL_ENV', '');
  vi.stubEnv('WASTEPAY_APP_MODE', 'live');
  vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
  vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v2');
  vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v2');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  mocks.poolConfigs.length = 0;
  mocks.prismaPgCalls.length = 0;
  __resetDbClients();
  __resetSchemaReadinessCache();
});

describe('managed-readonly-v2 application policy & security invariants', () => {
  it('rejects legacy receipt p0-readonly-v1 and requires p0-managed-readonly-v2 for managed admission', () => {
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v2');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-readonly-v1');

    expect(isManagedReadOnlyDatabasePolicy()).toBe(true);
    expect(isReadOnlyDatabasePolicy()).toBe(true);
    expect(applicationDatabaseSchema()).toBe('wastepay_data');
    expect(expectedReadOnlyReceipt()).toBe('p0-managed-readonly-v2');
    expect(isApprovedReadOnlyDeployment()).toBe(false);
    expect(isRestrictedAuditDeployment()).toBe(true);
    expect(() => createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime')).toThrow(
      'Database access disabled in restricted audit deployment'
    );

    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v2');
    expect(isApprovedReadOnlyDeployment()).toBe(true);
    expect(isRestrictedAuditDeployment()).toBe(false);
  });

  it('locks missing, malformed, and unsupported policy versions fail-closed', () => {
    for (const invalidPolicy of ['', 'unknown', 'managed-readonly-v1', 'MANAGED-READONLY-V2', ' managed-readonly-v2 ']) {
      vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
      vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', invalidPolicy);
      vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v2');

      expect(isManagedReadOnlyDatabasePolicy()).toBe(false);
      expect(isReadOnlyDatabasePolicy()).toBe(false);
      expect(expectedReadOnlyReceipt()).toBeUndefined();
      expect(applicationDatabaseSchema()).toBe('public');
      expect(isApprovedReadOnlyDeployment()).toBe(false);
      expect(isRestrictedAuditDeployment()).toBe(true);
      expect(() => createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime')).toThrow(
        'Database access disabled in restricted audit deployment'
      );
    }
  });

  it('locks incomplete production/VPS activation, application-shell, and unapproved Preview deployments', () => {
    // Incomplete production activation: policy set without application-readonly mode or receipt
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'normal');
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v2');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v2');
    expect(isApprovedReadOnlyDeployment()).toBe(false);
    expect(isRestrictedAuditDeployment()).toBe(true);
    expect(() => createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime')).toThrow();

    // application-shell stays locked even if managed policy and receipt are present
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-shell');
    expect(isApprovedReadOnlyDeployment()).toBe(false);
    expect(isRestrictedAuditDeployment()).toBe(true);
    expect(() => createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime')).toThrow();

    // Preview without matching receipt stays locked
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', '');
    expect(isApprovedReadOnlyDeployment()).toBe(false);
    expect(isRestrictedAuditDeployment()).toBe(true);
  });

  it('configures PostgreSQL search_path, read-only transaction options, and managed DB attestation (never flags alone)', async () => {
    stubApprovedManagedReadOnly();
    createPgPool(
      'postgresql://127.0.0.1:5432/local?sslmode=disable&options=-c%20search_path%3Dpublic',
      5,
      'wastepay_app_runtime'
    );

    expect(mocks.poolConfigs).toHaveLength(1);
    const poolConfig = mocks.poolConfigs[0];
    expect(poolConfig.connectionString).toBe('postgresql://127.0.0.1:5432/local');
    expect(poolConfig.options).toBe(
      '-c default_transaction_read_only=on -c statement_timeout=10000 -c search_path=pg_catalog,wastepay_data,pg_temp'
    );

    const verify = poolConfig.verify as (
      client: { query: (sql: string, params: unknown[]) => Promise<{ rows: Array<{ safe?: boolean }> }> },
      done: (err?: Error) => void
    ) => void;
    expect(typeof verify).toBe('function');

    // Attestation query must be MANAGED_READONLY_ATTESTATION_SQL (p0-managed-readonly-v2, wastepay_data), not legacy p0-readonly-v1
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    await new Promise<void>((resolve) => {
      verify(
        {
          query: async (sql, params) => {
            queries.push({ sql, params });
            return { rows: [{ safe: false }] };
          },
        },
        (err) => {
          expect(err?.message).toBe('Restricted database attestation failed');
          resolve();
        }
      );
    });
    expect(queries[0].sql).toBe(MANAGED_READONLY_ATTESTATION_SQL);
    expect(queries[0].sql).not.toBe(READONLY_ATTESTATION_SQL);
    expect(queries[0].sql).toContain("policy_version='p0-managed-readonly-v2'");
    expect(queries[0].sql).not.toContain("policy_version='p0-readonly-v1'");
    expect(queries[0].sql).toContain("n.nspname='wastepay_data'");
    expect(queries[0].sql).toContain("r.rolname='wastepay_migration'");
    expect(queries[0].sql).toContain('c.relrowsecurity AND c.relforcerowsecurity');
    expect(queries[0].params).toEqual(['wastepay_app_runtime']);

    // Previously failed pool stays permanently quarantined even if DB later reports safe
    await new Promise<void>((resolve) => {
      verify(
        {
          query: async () => ({ rows: [{ safe: true }] }),
        },
        (err) => {
          expect(err?.message).toBe('Restricted database attestation failed');
          resolve();
        }
      );
    });

    // Attestation query error fails closed without leaking underlying DB detail
    createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime');
    const errorVerify = mocks.poolConfigs[mocks.poolConfigs.length - 1].verify as typeof verify;
    await new Promise<void>((resolve) => {
      errorVerify(
        {
          query: async () => {
            throw new Error('sensitive relation detail');
          },
        },
        (err) => {
          expect(err?.message).toBe('Restricted database attestation failed');
          resolve();
        }
      );
    });

    // Passing DB attestation succeeds on healthy pool
    createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime');
    const healthyVerify = mocks.poolConfigs[mocks.poolConfigs.length - 1].verify as typeof verify;
    await new Promise<void>((resolve) => {
      healthyVerify(
        {
          query: async () => ({ rows: [{ safe: true }] }),
        },
        (err) => {
          expect(err).toBeUndefined();
          resolve();
        }
      );
    });

    // Attestation query timeout fails closed without leaking underlying detail
    const timeoutPool = createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime', {
      attestationTimeoutMs: 15,
    });
    const timeoutConfig = mocks.poolConfigs[mocks.poolConfigs.length - 1];
    const timeoutVerify = timeoutConfig.verify as (
      client: { query: (sql: string, params: unknown[]) => Promise<{ rows: Array<{ safe?: boolean }> }> },
      done: (err?: Error) => void
    ) => void;
    await new Promise<void>((resolve) => {
      timeoutVerify(
        {
          query: () => new Promise(() => {}),
        },
        (err) => {
          expect(err?.message).toBe('Restricted database attestation failed');
          resolve();
        }
      );
    });
    expect(timeoutPool).toBeDefined();

    // Missing or invalid expectedGroup throws fail-closed
    expect(() => createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_migration')).toThrow(
      'Restricted database purpose must be explicit'
    );
  });

  it('forces isolated credential mode, sets PrismaPg schema to wastepay_data, and blocks dedicated tenant DBs', () => {
    stubApprovedManagedReadOnly();
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('WASTEPAY_DB_CREDENTIAL_MODE', 'shared');
    vi.stubEnv('DATABASE_URL', 'postgresql://127.0.0.1:5432/shared');
    vi.stubEnv('DATABASE_RUNTIME_URL', '');

    expect(getCredentialMode()).toBe('isolated');
    expect(() => resolveRoleDatabaseUrl('runtime')).toThrow(DatabaseCredentialError);

    vi.stubEnv('DATABASE_RUNTIME_URL', 'postgresql://127.0.0.1:5432/runtime');
    getRuntimePrisma();
    expect(mocks.prismaPgCalls).toHaveLength(1);
    expect(mocks.prismaPgCalls[0].options).toEqual({ schema: 'wastepay_data' });

    // Dedicated tenant connections remain disabled under read-only/restricted deployments
    expect(() =>
      getTenantDb({
        id: 'tenant-dedicated',
        slug: 'dedicated',
        namaMitra: 'Dedicated',
        status: 'aktif',
        domains: [],
        dbConfig: { isDedicated: true, connectionString: 'postgresql://127.0.0.1:5432/dedicated' },
      } as never)
    ).toThrow('Dedicated tenant database access is disabled in restricted or read-only deployment');
  });

  it('parameterizes schema readiness checks with wastepay_data under managed-readonly-v2 and public otherwise', async () => {
    const observedValues: unknown[][] = [];
    mocks.prismaQueryRaw.mockImplementation(async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      observedValues.push(values);
      return [];
    });

    stubApprovedManagedReadOnly();
    await checkSchemaReadiness();
    expect(observedValues).toEqual([['wastepay_data'], ['wastepay_data'], ['wastepay_data']]);

    observedValues.length = 0;
    __resetSchemaReadinessCache();
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'readonly-v1');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-readonly-v1');
    await checkSchemaReadiness();
    expect(observedValues).toEqual([['public'], ['public'], ['public']]);
  });

  it('validates DATABASE_MIGRATION_URL single-schema wastepay_data and forbids fallback credentials in prisma.config.ts', async () => {
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v2');
    vi.stubEnv('DIRECT_URL', 'postgresql://127.0.0.1:5432/direct');
    vi.stubEnv('DATABASE_URL', 'postgresql://127.0.0.1:5432/legacy');

    // Missing schema param throws
    vi.stubEnv('DATABASE_MIGRATION_URL', 'postgresql://127.0.0.1:5432/migrate');
    vi.resetModules();
    await expect(import('../prisma.config')).rejects.toThrow(
      'Managed offline migrations require the explicit private schema'
    );

    // Wrong schema throws
    vi.stubEnv('DATABASE_MIGRATION_URL', 'postgresql://127.0.0.1:5432/migrate?schema=public');
    vi.resetModules();
    await expect(import('../prisma.config')).rejects.toThrow(
      'Managed offline migrations require the explicit private schema'
    );

    // Multiple schema params throw
    vi.stubEnv(
      'DATABASE_MIGRATION_URL',
      'postgresql://127.0.0.1:5432/migrate?schema=wastepay_data&schema=public'
    );
    vi.resetModules();
    await expect(import('../prisma.config')).rejects.toThrow(
      'Managed offline migrations require the explicit private schema'
    );

    // Whitespace-only DATABASE_MIGRATION_URL is normalized to undefined and never falls back to DIRECT_URL/DATABASE_URL
    vi.stubEnv('DATABASE_MIGRATION_URL', '   ');
    vi.resetModules();
    const withoutMigration = (await import('../prisma.config')).default as { datasource: { url?: string } };
    expect(withoutMigration.datasource.url).toBeUndefined();

    // Valid trimmed single-schema URL is accepted
    vi.stubEnv('DATABASE_MIGRATION_URL', '  postgresql://127.0.0.1:5432/migrate?schema=wastepay_data  ');
    vi.resetModules();
    const validConfig = (await import('../prisma.config')).default as { datasource: { url?: string } };
    expect(validConfig.datasource.url).toBe('postgresql://127.0.0.1:5432/migrate?schema=wastepay_data');
  }, 15_000);

  it('enforces verified actor and SET LOCAL reader roles in withAuthorizedTenant under managed-readonly-v2', async () => {
    stubApprovedManagedReadOnly();

    const executed: Array<{ sql: string; values: unknown[] }> = [];
    const fakeClient = {
      $transaction: async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          $executeRaw: async (input: TemplateStringsArray | { sql: string; values: unknown[] }, ...values: unknown[]) => {
            if ('sql' in input) executed.push(input);
            else executed.push({ sql: input.join('?'), values });
            return 1;
          },
        }),
    };

    // Missing or untrusted actor fails closed before starting transaction
    await expect(withAuthorizedTenant({ tenantId: 'tenant-a' }, async () => 'ok', fakeClient as never)).rejects.toThrow(
      'Identitas terverifikasi wajib tersedia untuk kebijakan read-only.'
    );
    await expect(
      withAuthorizedTenant({ tenantId: 'tenant-a', actorId: 1, actorRole: 'superuser' }, async () => 'ok', fakeClient as never)
    ).rejects.toThrow('Identitas terverifikasi wajib tersedia untuk kebijakan read-only.');

    // Reader roles bind exact literal SET LOCAL ROLE
    for (const [role, expectedSql] of [
      ['pelanggan', 'SET LOCAL ROLE wastepay_customer_read'],
      ['operasional', 'SET LOCAL ROLE wastepay_operations_read'],
      ['kasir', 'SET LOCAL ROLE wastepay_cashier_read'],
      ['petugas', 'SET LOCAL ROLE wastepay_driver_read'],
    ] as const) {
      executed.length = 0;
      const res = await withAuthorizedTenant(
        { tenantId: 'tenant-a', estateId: 10, actorId: 42, actorRole: role, customerId: role === 'pelanggan' ? 7 : null },
        async () => 'ok',
        fakeClient as never
      );
      expect(res).toBe('ok');
      expect(executed.some((entry) => entry.sql === expectedSql)).toBe(true);
    }

    // Admin role stays on pool role without reader role switch while still setting actor GUCs
    executed.length = 0;
    const adminRes = await withAuthorizedTenant(
      { tenantId: 'tenant-a', actorId: 1, actorRole: 'admin' },
      async () => 'ok',
      fakeClient as never
    );
    expect(adminRes).toBe('ok');
    expect(executed.some((entry) => entry.sql.includes('SET LOCAL ROLE'))).toBe(false);
  });

  it('denies payment, driver, cashier, and WhatsApp blast mutations while preserving narrow auth exceptions', async () => {
    stubApprovedManagedReadOnly();

    // Narrow authentication exceptions at proxy allowlist
    expect(readOnlyRequestAllowed('/api/auth/login', 'POST')).toBe(true);
    expect(readOnlyRequestAllowed('/api/auth/logout', 'POST')).toBe(true);
    for (const denied of [
      ['/api/auth/mobile-restore', 'POST'],
      ['/api/auth/ganti-password', 'POST'],
      ['/api/pembayaran', 'POST'],
      ['/api/pembayaran/1', 'PUT'],
      ['/api/pembayaran/1', 'DELETE'],
      ['/api/duitku/create', 'POST'],
      ['/api/whatsapp/send', 'POST'],
      ['/api/cron/billing', 'POST'],
      ['/api/pengangkutan/lapor', 'POST'],
      ['/kasir', 'POST'],
      ['/driver', 'POST'],
    ] as const) {
      expect(readOnlyRequestAllowed(denied[0], denied[1])).toBe(false);
      const res = await proxy(new NextRequest(`https://app.example.invalid${denied[0]}`, { method: denied[1] }));
      expect(res.status).toBe(403);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
    }
    expect(mocks.auth).not.toHaveBeenCalled();

    // Direct POST /api/pembayaran handler fails closed before opening any DB transaction
    const directPaymentRes = await recordPaymentPost(
      new Request('https://localhost/api/pembayaran', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tagihanId: 1, pelangganId: 1, jumlah: 50000, metode: 'tunai' }),
      })
    );
    expect(directPaymentRes.status).toBe(403);
    expect(mocks.withTenantRequest).not.toHaveBeenCalled();
    expect(mocks.prismaTransaction).not.toHaveBeenCalled();

    // Driver & Cashier workspaces render read-only status without mutation forms
    mocks.withTenantRequest
      .mockResolvedValueOnce({
        ok: true,
        data: [
          {
            id: 11,
            status: 'terjadwal',
            tanggal: new Date('2026-12-14T00:00:00Z'),
            pelanggan: { id: 1, nama: 'Warga', alamat: 'Jl. Mawar', kodePelanggan: 'KAL-001', patokanLokasi: null },
          },
        ],
        context: {},
      })
      .mockResolvedValueOnce({
        ok: true,
        data: [
          {
            id: 22,
            pelangganId: 1,
            jumlah: 50000,
            denda: 0,
            bulan: 12,
            tahun: 2026,
            noInvoice: 'INV-22',
            pelanggan: { kodePelanggan: 'KAL-001', nama: 'Warga' },
            pembayaran: [],
          },
        ],
        context: {},
      });

    const driverTree = await DriverWorkspacePage({ searchParams: Promise.resolve({}) });
    expect(collectElements(driverTree, (el) => el.type === 'form')).toHaveLength(0);
    expect(textContent(driverTree)).toContain('Assignment baca saja; laporan belum diaktifkan.');

    const kasirTree = await CashierWorkspacePage({ searchParams: Promise.resolve({}) });
    expect(collectElements(kasirTree, (el) => el.type === 'form')).toHaveLength(0);
    expect(textContent(kasirTree)).toContain('Mode baca saja.');

    // WhatsApp blast mutation fails closed under managed-readonly-v2 even if WA execution flag is enabled
    vi.stubEnv('WASTEPAY_WA_EXECUTION_ENABLED', 'yes');
    await expect(
      sendBlastWaWithRouting({
        targets: [{ phone: '0000000000', name: 'Test' }],
        messageTemplate: 'Halo {nama}',
        dryRun: false,
        scope: { tenantId: 'tenant-a' },
      })
    ).rejects.toThrow('Pengiriman WhatsApp belum diotorisasi.');
  });

  it('enforces managed-readonly-v3 receipt binding, rejects stale v2/v1 receipts, and bounds pool reuse', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('WASTEPAY_DEPLOYMENT_MODE', 'application-readonly');
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v3');
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v2');

    // Stale v2 or v1 receipt MUST be rejected under managed-readonly-v3 (no silent semantic downgrade)
    expect(expectedReadOnlyReceipt()).toBe('p0-managed-readonly-v3');
    expect(isManagedReadOnlyDatabasePolicy()).toBe(true);
    expect(isReadOnlyDatabasePolicy()).toBe(true);
    expect(applicationDatabaseSchema()).toBe('wastepay_data');
    expect(isApprovedReadOnlyDeployment()).toBe(false);
    expect(isRestrictedAuditDeployment()).toBe(true);
    expect(() => createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime')).toThrow(
      'Database access disabled in restricted audit deployment'
    );

    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-readonly-v1');
    expect(isApprovedReadOnlyDeployment()).toBe(false);

    // Matching p0-managed-readonly-v3 receipt unlocks approved read-only mode and uses MANAGED_READONLY_V3_ATTESTATION_SQL
    vi.stubEnv('WASTEPAY_CUTOVER_RECEIPT', 'p0-managed-readonly-v3');
    expect(isApprovedReadOnlyDeployment()).toBe(true);
    expect(isRestrictedAuditDeployment()).toBe(false);

    createPgPool('postgresql://127.0.0.1:5432/local', 5, 'wastepay_app_runtime');
    expect(mocks.poolConfigs).toHaveLength(1);
    const poolConfig = mocks.poolConfigs[0];
    expect(poolConfig.maxUses).toBe(25);
    expect(poolConfig.maxLifetimeSeconds).toBe(60);
    expect(poolConfig.options).toBe(
      '-c default_transaction_read_only=on -c statement_timeout=10000 -c search_path=pg_catalog,wastepay_data,pg_temp'
    );

    // Missing connection string never falls back to ambient PGHOST/PGUSER/PGDATABASE env vars
    vi.stubEnv('PGHOST', 'ambient-host.invalid');
    vi.stubEnv('PGUSER', 'postgres');
    createPgPool(undefined, 5, 'wastepay_app_runtime');
    expect(mocks.poolConfigs).toHaveLength(2);
    expect(mocks.poolConfigs[1].connectionString).toBeUndefined();
    expect(mocks.poolConfigs[1].host).toBe('unconfigured.invalid');
    expect(mocks.poolConfigs[1].port).toBe(1);

    const queries: string[] = [];
    const verify = poolConfig.verify as (
      client: { query: (sql: string, params: unknown[]) => Promise<{ rows: Array<{ safe?: boolean }> }> },
      done: (err?: Error) => void
    ) => void;
    await new Promise<void>((resolve) => {
      verify(
        {
          query: async (sql) => {
            queries.push(sql);
            return { rows: [{ safe: true }] };
          },
        },
        (err) => {
          expect(err).toBeUndefined();
          resolve();
        }
      );
    });
    expect(queries[0]).toContain("policy_version = 'p0-managed-readonly-v3'");
    expect(queries[0]).not.toContain("policy_version='p0-managed-readonly-v2'");

    // Payment mutation & WhatsApp blast remain denied under managed-readonly-v3; login stays allowed
    expect(readOnlyRequestAllowed('/api/auth/login', 'POST')).toBe(true);
    expect(readOnlyRequestAllowed('/api/pembayaran', 'POST')).toBe(false);
    const directPaymentRes = await recordPaymentPost(
      new Request('https://localhost/api/pembayaran', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tagihanId: 1, pelangganId: 1, jumlah: 50000, metode: 'tunai' }),
      })
    );
    expect(directPaymentRes.status).toBe(403);
  });
});
