# PostgreSQL 17 Isolated Verification Kit

**LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION**

Because the local Termux (`aarch64-unknown-linux-android`) environment only provides `PostgreSQL 18.7`, live PostgreSQL `17.x` compatibility remains **BLOCKED** until this kit executes on an isolated PostgreSQL `17.x` host or container.

## Covered Verification Sequence
1. Confirms `postgres --version` matches `17.x` and strips any remote/production environment variables.
2. Runs [p0-full-schema.integration.test.ts](file:///data/data/com.termux/files/home/wastepay-preview-clean/tests/p0-full-schema.integration.test.ts) on disposable Unix-socket PG 17.
3. Runs [managed-readonly-db-attestation.integration.test.ts](file:///data/data/com.termux/files/home/wastepay-preview-clean/tests/managed-readonly-db-attestation.integration.test.ts) on disposable Unix-socket PG 17 (`beforeAll` + exploit reproduction + `00`–`06` SQL scripts + `26` adversarial scenarios + positive-path role checks + `p0-managed-readonly-v3` receipt + `90_CONTAINMENT_ROLLBACK.sql` + post-rollback fail-closed check).

## Reproducible Container Execution (Supported Docker/Linux x86_64 or arm64 Host)
```bash
docker build -f docs/security/p0/pg17-verification-kit/Dockerfile.pg17 -t wastepay-pg17-verify .
docker run --rm --network=none -v "$PWD":/workspace:ro --tmpfs /tmp:rw,exec wastepay-pg17-verify \
  bash -c "cp -a /workspace /tmp/run && cd /tmp/run && bash docs/security/p0/pg17-verification-kit/run-pg17-verification.sh"
```
Notice `--network=none` enforces strict air-gapped zero-remote-connection execution.
