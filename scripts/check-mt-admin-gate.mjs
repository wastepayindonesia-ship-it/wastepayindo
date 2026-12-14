import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Release evidence completeness only; never provisions accounts or contacts services.
export const REQUIRED_CHECKS = Object.freeze({
  'identity-membership-session': 'T4',
  'six-distinct-principals': 'T4',
  'restricted-database-rls': 'T4',
  'bidirectional-resource-ownership': 'T4',
  'active-assignment-minimum-dto': 'T4',
  'api-crud-bulk-search': 'T4',
  'dashboard-navigation-direct-routing': 'T4',
  'billing-commission-reporting': 'T4',
  'private-media-export-cache': 'T4',
  'cross-tenant-regressions': 'T4',
  'protected-preview-safety': 'T4',
  'owner-live-audit': 'T4',
});

export function evaluateGate(input) {
  const failures = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['invalid manifest'];
  if (input.gate !== 'MT-ADMIN' || input.schemaVersion !== 2) failures.push('invalid gate/version');
  if (input.productionChanges !== false) failures.push('production changes forbidden');
  if (input.destructiveTestsDisposableOnly !== true) failures.push('destructive tests must use disposable local databases');
  if (input.hostedSeed !== false) failures.push('hosted seed/demo provisioning forbidden');
  if (!Array.isArray(input.checks)) return [...failures, 'checks missing'];
  const ids = input.checks.map((check) => check?.id);
  if (new Set(ids).size !== ids.length) failures.push('duplicate checks');
  if (ids.some((id) => !Object.hasOwn(REQUIRED_CHECKS, id))) failures.push('unknown checks');
  for (const id of Object.keys(REQUIRED_CHECKS)) {
    const check = input.checks.find((item) => item?.id === id);
    if (!check || check.status !== 'PASS') {
      failures.push(`${id}: OPEN`);
      continue;
    }
    // T5/production evidence cannot substitute for the authorized Preview audit.
    if (check.tier !== REQUIRED_CHECKS[id]) failures.push(`${id}: authorized T4 evidence required`);
    if (!Array.isArray(check.evidence) || check.evidence.length === 0 ||
        check.evidence.some((ref) => typeof ref !== 'string' || !ref.trim())) {
      failures.push(`${id}: evidence references missing`);
    }
    if (typeof check.reviewedBy !== 'string' || !check.reviewedBy.trim()) failures.push(`${id}: independent review missing`);
    if (typeof check.revision !== 'string' || !/^[a-f0-9]{40}$/.test(check.revision)) failures.push(`${id}: exact revision missing`);
    if (check.failed !== 0 || check.skipped !== 0 || !Number.isSafeInteger(check.passed) || check.passed < 1) {
      failures.push(`${id}: failed/skipped/absent verification`);
    }
  }
  return failures;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const manifest = JSON.parse(readFileSync(new URL('../docs/security/p0/MT_ADMIN_EVIDENCE.json', import.meta.url), 'utf8'));
    const failures = evaluateGate(manifest);
    console.log(failures.length ? `MT-ADMIN BLOCKED\n${failures.join('\n')}` : 'MT-ADMIN evidence complete; independent artifact review and deployment approval still required');
    process.exitCode = failures.length ? 1 : 0;
  } catch {
    console.error('MT-ADMIN BLOCKED: evidence manifest unreadable/invalid');
    process.exitCode = 1;
  }
}
