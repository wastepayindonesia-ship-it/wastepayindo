/**
 * Phase 7B Replacement Acceptance Suite for missing package.json test:mt-admin entry.
 * Verifies current RBAC hierarchy boundaries, isolated DB credential mode, RLS role mapping,
 * and preserved 5% MITRA / 10% WASTEPAY commission business invariants.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canAssumeMembershipRole,
  hasRole,
  isTenantMemberRole,
  isTenantStaffRole,
  type SessionUser,
} from '../src/lib/rbac';
import {
  DEFAULT_COMMISSION_MITRA,
  DEFAULT_COMMISSION_WASTEPAY,
  calculateFeeSplit,
  officialRateForNewCommission,
} from '../src/lib/commission';
import { withAuthorizedTenant } from '../src/lib/tenant/rls-client';

function makeUser(role: string): SessionUser {
  return { id: 1, email: `${role}-synthetic`, nama: role, role, tenantId: 'tenant-a' };
}

describe('MT-ADMIN principal-permissions & business fee invariants', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prevents rank inheritance into isolated operasional/pelanggan roles and blocks cross-tier escalation', () => {
    expect(isTenantStaffRole('superadmin')).toBe(false);
    expect(isTenantStaffRole('pelanggan')).toBe(false);
    expect(isTenantMemberRole('pelanggan')).toBe(true);
    expect(isTenantMemberRole('superadmin')).toBe(false);

    // operacional requires explicit operasional or admin capability; kasir/petugas cannot inherit it
    expect(hasRole(makeUser('admin'), 'operasional')).toBe(true);
    expect(hasRole(makeUser('operasional'), 'operasional')).toBe(true);
    expect(hasRole(makeUser('kasir'), 'operasional')).toBe(false);
    expect(hasRole(makeUser('petugas'), 'operasional')).toBe(false);
    // operasional cannot assume petugas/kasir hierarchy ranks either
    expect(hasRole(makeUser('operasional'), 'petugas')).toBe(false);
    expect(hasRole(makeUser('pelanggan'), 'petugas')).toBe(false);

    // canAssumeMembershipRole guards staff/customer switching strictly
    expect(canAssumeMembershipRole('pelanggan', 'kasir')).toBe(false);
    expect(canAssumeMembershipRole('kasir', 'admin')).toBe(false);
    expect(canAssumeMembershipRole('admin', 'operasional')).toBe(true);
    expect(canAssumeMembershipRole('kasir', 'operasional')).toBe(false);
  });

  it('rejects unverified or non-allowlisted actor roles inside withAuthorizedTenant under read-only policy', async () => {
    vi.stubEnv('WASTEPAY_DB_POLICY_VERSION', 'managed-readonly-v3');
    const mockTx = { $executeRaw: vi.fn().mockResolvedValue(1) };
    const mockClient = { $transaction: vi.fn((fn: (tx: typeof mockTx) => unknown) => fn(mockTx)) };

    await expect(
      withAuthorizedTenant({ tenantId: 'tenant-a', actorId: 0, actorRole: 'admin' }, async () => 'no', mockClient as never)
    ).rejects.toThrow('Identitas terverifikasi wajib tersedia');

    await expect(
      withAuthorizedTenant({ tenantId: 'tenant-a', actorId: 2, actorRole: 'wastepay_migration' }, async () => 'no', mockClient as never)
    ).rejects.toThrow('Identitas terverifikasi wajib tersedia');
  });

  it('preserves 5% partner-sourced and 10% WastePay-sourced commission rules and rejects overrides', () => {
    expect(DEFAULT_COMMISSION_MITRA).toBe(5);
    expect(DEFAULT_COMMISSION_WASTEPAY).toBe(10);

    expect(officialRateForNewCommission('MITRA')).toEqual({ sumberAkuisisi: 'MITRA', ratePersen: 5 });
    expect(officialRateForNewCommission('WASTEPAY')).toEqual({ sumberAkuisisi: 'WASTEPAY', ratePersen: 10 });
    expect(() => officialRateForNewCommission('MITRA', 8)).toThrow('Tarif komisi historis berbeda');
    expect(() => officialRateForNewCommission('WASTEPAY', 5)).toThrow('Tarif komisi historis berbeda');

    const mitraOnline = calculateFeeSplit({ tarif: 100000, sumberAkuisisi: 'MITRA', isOnlinePoolPayment: true });
    expect(mitraOnline.ratePersen).toBe(5);
    expect(mitraOnline.feeWastePay).toBe(5000);
    expect(mitraOnline.hakBersihMitra).toBe(95000);

    const wastepayCash = calculateFeeSplit({ tarif: 100000, sumberAkuisisi: 'WASTEPAY', isOnlinePoolPayment: false });
    expect(wastepayCash.ratePersen).toBe(10);
    expect(wastepayCash.feeWastePay).toBe(10000);
    expect(wastepayCash.netLedgerDelta).toBe(-10000);
  });
});
