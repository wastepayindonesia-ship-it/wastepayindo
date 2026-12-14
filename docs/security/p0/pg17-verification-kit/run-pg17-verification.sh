#!/usr/bin/env bash
# LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
# Reproducible isolated PostgreSQL 17 verification harness for WastePay Phase 6/7/7B.
set -euo pipefail

EVIDENCE_PREFIX="${1:-/tmp/pg17-evidence}"
mkdir -p "$(dirname "${EVIDENCE_PREFIX}")"

# PostgreSQL initdb refuses to run as root inside containers; drop to postgres cleanly.
if [[ "$(id -u)" -eq 0 ]] && id -u postgres >/dev/null 2>&1; then
  if [[ -d /opt/wastepay-deps/node_modules ]]; then
    rm -rf ./node_modules
    ln -s /opt/wastepay-deps/node_modules ./node_modules
  fi
  chown -R postgres:postgres . "$(dirname "${EVIDENCE_PREFIX}")"
  if command -v gosu >/dev/null 2>&1; then
    exec gosu postgres "$0" "$@"
  fi
  exec su -s /bin/bash postgres -c "exec $(printf '%q ' "$0" "$@")"
fi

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
unset DATABASE_URL DIRECT_URL DATABASE_RUNTIME_URL DATABASE_MIGRATION_URL DATABASE_IDENTITY_URL DATABASE_ADMIN_URL DATABASE_CORE_URL DATABASE_WORKER_URL VERCEL_TOKEN SUPABASE_SERVICE_ROLE_KEY || true

LOG_FILE="${EVIDENCE_PREFIX}.log"
JSON_FILE="${EVIDENCE_PREFIX}.json"

echo "1. Checking local cluster version guard & running PG 17 policy + full schema + 26+ adversarial & TOCTOU scenarios..."
set +e
node ./node_modules/vitest/vitest.mjs run --reporter=verbose \
  tests/managed-application-policy.test.ts \
  tests/p0-full-schema.integration.test.ts \
  tests/managed-readonly-db-attestation.integration.test.ts \
  | tee "${LOG_FILE}"
SUITE_EXIT=${PIPESTATUS[0]}
set -e

ARCH="$(uname -m)"
COMMIT_HEAD="$(git rev-parse HEAD 2>/dev/null || echo 'unknown')"
cat > "${JSON_FILE}" <<EOF
{
  "pgVersion": "${PG_VER}",
  "architecture": "${ARCH}",
  "commit": "${COMMIT_HEAD}",
  "exitCode": ${SUITE_EXIT},
  "networkMode": "isolated-unix-socket-only",
  "syntheticOnly": true
}
EOF

if [[ ${SUITE_EXIT} -ne 0 ]]; then
  echo "PG17_VERIFICATION_FAILED (exit ${SUITE_EXIT})" >&2
  exit "${SUITE_EXIT}"
fi

echo "PG17_VERIFICATION_PASS"
