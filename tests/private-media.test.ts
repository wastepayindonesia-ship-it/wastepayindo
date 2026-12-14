/**
 * Phase 7B Replacement Acceptance Suite for missing package.json test:mt-admin entry.
 * Authored strictly against current private-media, uploads denial, and bukti route code
 * (original file never existed in git history).
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  withTenantRequest: vi.fn(),
}));

vi.mock('@/lib/tenant/authorized-request', () => ({
  withTenantRequest: mocks.withTenantRequest,
}));

import { GET as uploadGet, HEAD as uploadHead } from '../src/app/uploads/[...path]/route';
import { GET as buktiGet } from '../src/app/api/pembayaran/[id]/bukti/route';
import {
  detectPrivateImage,
  localPrivateMediaAdapter,
  privateObjectStoreAdapter,
  readPrivateImage,
  storePrivateImage,
} from '../src/lib/server/private-media';

const SAMPLE_PNG = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
]);

describe('MT-ADMIN private-media contracts', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    while (dirs.length > 0) {
      await rm(dirs.pop()!, { recursive: true, force: true });
    }
  });

  it('denies legacy /uploads/[...path] GET and HEAD with 404 and private no-store headers', async () => {
    for (const fn of [uploadGet, uploadHead]) {
      const res = await fn(new Request('https://app.example.invalid/uploads/tenants/a/proof.jpg'), {
        params: Promise.resolve({ path: ['tenants', 'a', 'proof.jpg'] }),
      });
      expect(res.status).toBe(404);
      expect(res.headers.get('cache-control')).toBe('private, no-store, max-age=0');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });

  it('binds opaque private-media:v1 references to SHA-256 tenant hash and blocks cross-tenant reads & public buckets', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'wp-priv-media-'));
    dirs.push(tmp);
    const adapter = localPrivateMediaAdapter(tmp);

    expect(detectPrivateImage(SAMPLE_PNG)).toBe('image/png');
    await expect(storePrivateImage('pembayaran', 'tenant-a', SAMPLE_PNG, 'image/jpeg', adapter)).rejects.toThrow(
      'Invalid private image'
    );

    const ref = await storePrivateImage('pembayaran', 'tenant-a', SAMPLE_PNG, 'image/png', adapter);
    expect(ref).toMatch(/^private-media:v1:pembayaran:[a-f0-9]{64}:[a-f0-9]{32}:png$/);

    const ownRead = await readPrivateImage(ref, 'pembayaran', 'tenant-a', adapter);
    expect(ownRead?.contentType).toBe('image/png');
    expect(ownRead?.bytes.equals(SAMPLE_PNG)).toBe(true);

    // Same reference MUST fail under different tenant or different media kind
    await expect(readPrivateImage(ref, 'pembayaran', 'tenant-b', adapter)).rejects.toThrow(
      'Invalid private media reference'
    );
    await expect(readPrivateImage(ref, 'pelanggan', 'tenant-a', adapter)).rejects.toThrow(
      'Invalid private media reference'
    );

    // Public directory root & non-private object bucket fail closed
    expect(() => localPrivateMediaAdapter(path.join(process.cwd(), 'public', 'sub'))).toThrow(
      'Private media root cannot be public'
    );
    const publicBucketAdapter = privateObjectStoreAdapter({
      bucketIsPrivate: async () => false,
      putIfAbsent: async () => {},
      get: async () => null,
    });
    await expect(storePrivateImage('pelanggan', 'tenant-a', SAMPLE_PNG, 'image/png', publicBucketAdapter)).rejects.toThrow(
      'Private bucket required'
    );
  });

  it('enforces cashier+ tenant-scoped authorization on GET /api/pembayaran/[id]/bukti and denies cross-tenant leaks', async () => {
    const badIdRes = await buktiGet(new Request('https://app.example.invalid/api/pembayaran/abc/bukti'), {
      params: Promise.resolve({ id: 'abc' }),
    });
    expect(badIdRes.status).toBe(404);
    expect(mocks.withTenantRequest).not.toHaveBeenCalled();

    mocks.withTenantRequest.mockResolvedValueOnce({
      ok: false,
      response: new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 }),
    });
    const deniedRes = await buktiGet(new Request('https://app.example.invalid/api/pembayaran/98/bukti'), {
      params: Promise.resolve({ id: '98' }),
    });
    expect(deniedRes.status).toBe(403);

    mocks.withTenantRequest.mockResolvedValueOnce({
      ok: true,
      context: { tenantId: 'tenant-a' },
      data: null,
    });
    const missingRes = await buktiGet(new Request('https://app.example.invalid/api/pembayaran/99/bukti'), {
      params: Promise.resolve({ id: '99' }),
    });
    expect(mocks.withTenantRequest).toHaveBeenCalledWith(expect.any(Request), 'kasir', expect.any(Function));
    expect(missingRes.status).toBe(404);

    mocks.withTenantRequest.mockResolvedValueOnce({
      ok: true,
      context: { tenantId: 'tenant-a' },
      data: {
        pelangganId: 10,
        buktiBayar: 'private-media:v1:pembayaran:' + 'a'.repeat(64) + ':' + 'b'.repeat(32) + ':png',
        tagihan: { tenantId: 'tenant-b', pelangganId: 10 },
      },
    });
    const crossTenantRes = await buktiGet(new Request('https://app.example.invalid/api/pembayaran/100/bukti'), {
      params: Promise.resolve({ id: '100' }),
    });
    expect(crossTenantRes.status).toBe(404);
  });
});
