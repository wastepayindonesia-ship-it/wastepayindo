import { describe, it, expect, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertSafePublicOrigin } from '../deploy/container-entrypoint.mjs';
import { runBillingJob } from '../deploy/run-billing-job.mjs';

describe('portable container safety', () => {
  it('blocks uploads and public-tree symlinks at runtime without reading file content', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wastepay-container-test-'));
    try {
      const safe = path.join(root, 'public'); await mkdir(safe);
      expect(() => assertSafePublicOrigin(safe)).not.toThrow();
      await mkdir(path.join(safe, 'Uploads'));
      expect(() => assertSafePublicOrigin(safe)).toThrow('Unsafe public origin');
      const linked = path.join(root, 'linked'); await mkdir(linked);
      await writeFile(path.join(root, 'synthetic.txt'), 'synthetic-only');
      await symlink(path.join(root, 'synthetic.txt'), path.join(linked, 'asset'));
      expect(() => assertSafePublicOrigin(linked)).toThrow('Unsafe public origin');
      await symlink(safe, path.join(root, 'root-link'));
      expect(() => assertSafePublicOrigin(path.join(root, 'root-link'))).toThrow('Unsafe public origin');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it('does not bake secrets, run migrations, or mount a public media origin', () => {
    const docker = readFileSync('Dockerfile', 'utf8');
    const compose = readFileSync('docker-compose.yml', 'utf8');
    expect(docker).not.toMatch(/ARG\s+(DATABASE|JWT|SECRET)/);
    expect(docker).not.toMatch(/prisma\s+(migrate|db\s+push)/);
    expect(docker).toContain('USER 1001:1001');
    expect(docker).toContain('standalone');
    expect(compose).not.toContain('public/uploads');
    expect(compose).toContain('127.0.0.1:3000:3000');
    expect(compose).toContain('profiles: [jobs]');
    expect(compose).toContain('read_only: true');
  });
});

describe('portable billing job: no live requests in tests', () => {
  const enabled = { WASTEPAY_BILLING_JOB_ENABLED: 'yes', CRON_SECRET: 'x'.repeat(32) };
  it('is disabled by default, including with production credentials present', async () => {
    const request = vi.fn();
    expect((await runBillingJob({ CRON_SECRET: enabled.CRON_SECRET }, request)).state).toBe('disabled');
    expect(request).not.toHaveBeenCalled();
  });
  it.each([{ VERCEL_ENV: 'preview' }, { WASTEPAY_DEPLOYMENT_MODE: 'audit' }])('refuses audit mode %j', async (mode) => {
    const request = vi.fn();
    expect((await runBillingJob({ ...enabled, ...mode }, request)).state).toBe('audit-denied');
    expect(request).not.toHaveBeenCalled();
  });
  it.each(['https://example.invalid:3000', 'http://localhost:3000/other', 'http://user:password@localhost:3000', 'http://localhost:3000?secret=forbidden', 'file:///tmp/job'])('refuses unapproved job origin %s', async (origin) => {
    const request = vi.fn();
    expect((await runBillingJob({ ...enabled, WASTEPAY_JOB_ORIGIN: origin }, request)).state).toBe('configuration-denied');
    expect(request).not.toHaveBeenCalled();
  });
  it('uses a header, no redirects or response-body logs, and never retries HTTP failures', async () => {
    const request = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    const result = await runBillingJob(enabled, request);
    expect(result).toEqual({ state: 'http-failed-reconcile', httpStatus: 503, exitCode: 1 });
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0];
    expect(String(url)).toBe('http://wastepay:3000/api/cron/billing');
    expect(options.redirect).toBe('error');
    expect(options.headers.Authorization).toBe(`Bearer ${enabled.CRON_SECRET}`);
    expect(JSON.stringify(result)).not.toContain(enabled.CRON_SECRET);
  });
  it('runs exactly once on explicit approval with mocked successful HTTP', async () => {
    const request = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    expect(await runBillingJob(enabled, request)).toEqual({ state: 'completed', httpStatus: 200, exitCode: 0 });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('treats a timeout as ambiguous, not a reason to retry financial writes', async () => {
    const request = vi.fn().mockRejectedValue(new Error('synthetic timeout'));
    expect((await runBillingJob(enabled, request)).state).toBe('ambiguous-reconcile-before-retry');
    expect(request).toHaveBeenCalledTimes(1);
  });
});
