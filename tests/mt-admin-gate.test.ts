import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { evaluateGate, REQUIRED_CHECKS } from '../scripts/check-mt-admin-gate.mjs';

// Synthetic completeness fixture, NOT evidence that any application permission works.
function completeFixture() {
  return {
    gate: 'MT-ADMIN', schemaVersion: 2, productionChanges: false, destructiveTestsDisposableOnly: true, hostedSeed: false,
    checks: Object.keys(REQUIRED_CHECKS).map((id) => ({
      id, status: 'PASS', tier: 'T4', evidence: ['synthetic://test-only'],
      reviewedBy: 'synthetic-reviewer', revision: 'a'.repeat(40),
      passed: 1, failed: 0, skipped: 0,
    })),
  };
}

describe('mandatory MT-ADMIN evidence gate (not authorization evidence)', () => {
  it('keeps incomplete release evidence blocked, even if unit suites are green', () => {
    const manifest = completeFixture();
    manifest.checks.forEach((check) => { check.status = 'OPEN'; });
    expect(evaluateGate(manifest)).toHaveLength(Object.keys(REQUIRED_CHECKS).length);
  });

  it('tracks every mandatory group in the repository manifest without authorizing production changes', () => {
    const manifest = JSON.parse(readFileSync(new URL('../docs/security/p0/MT_ADMIN_EVIDENCE.json', import.meta.url), 'utf8'));
    expect(manifest.gate).toBe('MT-ADMIN');
    expect(manifest.productionChanges).toBe(false);
    expect(manifest.destructiveTestsDisposableOnly).toBe(true);
    expect(manifest.hostedSeed).toBe(false);
    expect(manifest.checks.map((check: { id: string }) => check.id).sort()).toEqual(Object.keys(REQUIRED_CHECKS).sort());
  });

  it('accepts a complete synthetic schema fixture only', () => {
    expect(evaluateGate(completeFixture())).toEqual([]);
  });

  for (const id of Object.keys(REQUIRED_CHECKS)) {
    it(`cannot omit ${id}`, () => {
      const manifest = completeFixture();
      manifest.checks = manifest.checks.filter((check) => check.id !== id);
      expect(evaluateGate(manifest)).toContain(`${id}: OPEN`);
    });
  }

  it.each(['T0', 'T1', 'T2', 'T3', 'T5'])('does not substitute %s for authorized Preview evidence', (tier) => {
    const manifest = completeFixture();
    manifest.checks[0].tier = tier;
    expect(evaluateGate(manifest).length).toBeGreaterThan(0);
  });

  it.each(['failed', 'skipped'])('blocks %s verification', (field) => {
    const manifest = completeFixture();
    Object.assign(manifest.checks[0], { [field]: 1 });
    expect(evaluateGate(manifest).length).toBeGreaterThan(0);
  });

  it('rejects absent artifacts, review and exact revision', () => {
    const manifest = completeFixture();
    Object.assign(manifest.checks[0], { evidence: [], reviewedBy: '', revision: 'main' });
    expect(evaluateGate(manifest)).toHaveLength(3);
  });

  it('rejects duplicates, unknown checks and unsafe environments', () => {
    const manifest = completeFixture();
    manifest.checks.push(manifest.checks[0], { ...manifest.checks[0], id: 'menu-hidden' });
    Object.assign(manifest, { productionChanges: true, destructiveTestsDisposableOnly: false });
    expect(evaluateGate(manifest)).toHaveLength(4);
  });

  it('does not require hosted demo accounts and rejects attempts to seed the sensitive database', () => {
    const manifest = completeFixture();
    expect(Object.keys(REQUIRED_CHECKS)).not.toContain('synthetic-demo-owner-audit');
    expect(evaluateGate(manifest)).toEqual([]);
    manifest.hostedSeed = true;
    expect(evaluateGate(manifest)).toContain('hosted seed/demo provisioning forbidden');
  });

  it.each([null, {}, [], { gate: 'MT-ADMIN', schemaVersion: 1, checks: null }])('fails closed for malformed input %j', (manifest) => {
    expect(evaluateGate(manifest).length).toBeGreaterThan(0);
  });
});
