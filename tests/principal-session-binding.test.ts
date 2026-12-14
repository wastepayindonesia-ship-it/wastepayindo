/**
 * Phase 7B Replacement Acceptance Suite for missing package.json test:mt-admin entry.
 * Verifies current JWT session binding in src/lib/auth.ts against DB identity, tokenVersion,
 * tenantId, role, customerId, and active TenantMembership.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findLoginIdentities: vi.fn(),
  findSessionIdentity: vi.fn(),
  findMembership: vi.fn(),
  revokeUserSessions: vi.fn(),
}));

vi.mock('@/lib/server/identity-store', () => ({
  findLoginIdentities: mocks.findLoginIdentities,
  findSessionIdentity: mocks.findSessionIdentity,
  findMembership: mocks.findMembership,
  revokeUserSessions: mocks.revokeUserSessions,
}));

import { createSession, verifySessionToken } from '../src/lib/auth';

describe('MT-ADMIN principal-session-binding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseAdmin = {
    id: 10,
    email: 'admin-synthetic',
    nama: 'Admin Synthetic',
    role: 'admin',
    tenantId: 'tenant-a',
    customerId: null,
    aktif: true,
    tokenVersion: 2,
  };

  it('verifies session when id, tokenVersion, tenantId, role, and active membership all match', async () => {
    const token = await createSession(baseAdmin);
    mocks.findSessionIdentity.mockResolvedValueOnce(baseAdmin);
    mocks.findMembership.mockResolvedValueOnce({ role: 'admin', estateId: null, aktif: true });

    const session = await verifySessionToken(token);
    expect(session).toEqual({
      id: 10,
      email: 'admin-synthetic',
      nama: 'Admin Synthetic',
      role: 'admin',
      tenantId: 'tenant-a',
    });
  });

  it('fails closed on revoked tokenVersion, inactive user, tenant transfer, role change, missing membership, or core mismatch', async () => {
    const token = await createSession(baseAdmin);

    // 1. Stale tokenVersion
    mocks.findSessionIdentity.mockResolvedValueOnce({ ...baseAdmin, tokenVersion: 3 });
    expect(await verifySessionToken(token)).toBeNull();

    // 2. Inactive user
    mocks.findSessionIdentity.mockResolvedValueOnce({ ...baseAdmin, aktif: false });
    expect(await verifySessionToken(token)).toBeNull();

    // 3. Reassigned to another tenant
    mocks.findSessionIdentity.mockResolvedValueOnce({ ...baseAdmin, tenantId: 'tenant-b' });
    expect(await verifySessionToken(token)).toBeNull();

    // 4. Role changed in DB without token re-issue
    mocks.findSessionIdentity.mockResolvedValueOnce({ ...baseAdmin, role: 'kasir' });
    expect(await verifySessionToken(token)).toBeNull();

    // 5. Missing TenantMembership
    mocks.findSessionIdentity.mockResolvedValueOnce(baseAdmin);
    mocks.findMembership.mockResolvedValueOnce(null);
    expect(await verifySessionToken(token)).toBeNull();

    // 6. Incompatible membership role (admin trying to use petugas token or viceversa)
    mocks.findSessionIdentity.mockResolvedValueOnce({ ...baseAdmin, role: 'petugas' });
    const driverToken = await createSession({ ...baseAdmin, role: 'petugas' });
    mocks.findSessionIdentity.mockResolvedValueOnce({ ...baseAdmin, role: 'petugas' });
    mocks.findMembership.mockResolvedValueOnce({ role: 'admin', estateId: null, aktif: true });
    expect(await verifySessionToken(driverToken)).toBeNull();

    // 7. Customer binding mismatch for pelanggan session
    const custUser = { ...baseAdmin, id: 20, role: 'pelanggan', customerId: 501 };
    const custToken = await createSession(custUser);
    mocks.findSessionIdentity.mockResolvedValueOnce({ ...custUser, customerId: 502 });
    expect(await verifySessionToken(custToken)).toBeNull();
  });
});
