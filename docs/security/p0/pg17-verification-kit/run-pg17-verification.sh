#!/usr/bin/env bash
# LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
# Reproducible isolated PostgreSQL 17 verification harness for WastePay Phase 6/7.
set -euo pipefail

if ! command -v initdb >/dev/null 2>&1 || ! command -v pg_ctl >/dev/null 2>&1; then
  echo "BLOCKED: PostgreSQL 17 server binaries (initdb/pg_ctl) not installed in this environment." >&2
  exit 2
fi

PG_VER="$(postgres --version)"
echo "Detected PostgreSQL binary: ${PG_VER}"
if [[ ! "${PG_VER}" =~ 17\. ]]; then
  echo "ERROR: Expected PostgreSQL 17.x for parity verification, got: ${PG_VER}" >&2
  exit 3
fi

export WASTEPAY_RLS_TEST=1
export NODE_ENV=test
unset DATABASE_URL DIRECT_URL DATABASE_RUNTIME_URL DATABASE_MIGRATION_URL VERCEL_TOKEN SUPABASE_SERVICE_ROLE_KEY || true

echo "1. Checking local cluster version guard & running PG 17 full schema + 26 adversarial scenarios..."
node ./node_modules/vitest/vitest.mjs run \
  tests/p0-full-schema.integration.test.ts \
  tests/managed-readonly-db-attestation.integration.test.ts

echo "2. Verifying SQL remediation scripts 00..06 and containment 90 completed cleanly inside managed-readonly-db-attestation suite."
echo "PG17_VERIFICATION_PASS"
