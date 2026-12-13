import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, symlink, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { assertSafePublicOrigin } from '../deploy/container-entrypoint.mjs';
import { runBillingJob } from '../deploy/run-billing-job.mjs';

test('runtime rejects legacy public mounts and symlinks', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'wastepay-origin-test-'));
  try {
    await mkdir(path.join(root, 'public'));
    assert.doesNotThrow(() => assertSafePublicOrigin(path.join(root, 'public')));
    await mkdir(path.join(root, 'public', 'uploads'));
    assert.throws(() => assertSafePublicOrigin(path.join(root, 'public')));
    await symlink(path.join(root, 'public'), path.join(root, 'link'));
    assert.throws(() => assertSafePublicOrigin(path.join(root, 'link')));
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('job defaults disabled, refuses audit/external origin, never retries', async () => {
  let calls = 0;
  const request = async () => { calls++; return new Response(null, { status: 503 }); };
  const enabled = { WASTEPAY_BILLING_JOB_ENABLED: 'yes', CRON_SECRET: 'x'.repeat(32) };
  assert.equal((await runBillingJob({}, request)).state, 'disabled');
  assert.equal((await runBillingJob({ ...enabled, VERCEL_ENV: 'preview' }, request)).state, 'audit-denied');
  assert.equal((await runBillingJob({ ...enabled, WASTEPAY_JOB_ORIGIN: 'https://example.invalid:3000' }, request)).state, 'configuration-denied');
  assert.equal(calls, 0);
  assert.deepEqual(await runBillingJob(enabled, request), { state: 'http-failed-reconcile', httpStatus: 503, exitCode: 1 });
  assert.equal(calls, 1);
});
