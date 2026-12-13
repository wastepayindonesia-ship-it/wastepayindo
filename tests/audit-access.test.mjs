import test from 'node:test';
import assert from 'node:assert/strict';
import { auditRequestDisposition, isRestrictedAuditDeployment } from '../src/lib/deployment-access.ts';
test('read-only shell cannot grant access to application APIs or Server Actions', () => {
  for (const path of ['/api/auth/login','/api/pembayaran','/api/duitku/callback','/api/cron/reminder','/preview-audit','/login','/_next/static/chunk.js']) {
    for (const method of ['POST','PUT','PATCH','DELETE','OPTIONS']) assert.equal(auditRequestDisposition(path, method), 'deny');
  }
  for (const path of ['/api/pelanggan','/api/publik/live-report','/api/pembayaran/1/bukti','/api/pelanggan/1/foto.svg','/_next/image']) assert.equal(auditRequestDisposition(path, 'GET'), 'deny');
  for (const path of ['/dashboard','/driver','/portal','/kasir','/operasional','/uploads/photo.jpg','/']) assert.equal(auditRequestDisposition(path, 'GET'), 'redirect');
  for (const path of ['/preview-audit','/login','/api/health','/_next/static/chunk.js']) {
    assert.equal(auditRequestDisposition(path, 'GET'), 'allow');
    assert.equal(auditRequestDisposition(path, 'HEAD'), 'allow');
  }
});
test('Preview cannot disable its audit fence through a normal-mode flag', () => {
  const prior = { vercel: process.env.VERCEL_ENV, mode: process.env.WASTEPAY_DEPLOYMENT_MODE };
  try {
    process.env.VERCEL_ENV = 'preview'; process.env.WASTEPAY_DEPLOYMENT_MODE = 'normal';
    assert.equal(isRestrictedAuditDeployment(), true);
    process.env.VERCEL_ENV = 'production'; process.env.WASTEPAY_DEPLOYMENT_MODE = 'audit';
    assert.equal(isRestrictedAuditDeployment(), true);
  } finally {
    for (const [key,value] of [['VERCEL_ENV',prior.vercel],['WASTEPAY_DEPLOYMENT_MODE',prior.mode]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
