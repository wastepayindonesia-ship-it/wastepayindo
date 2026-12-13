# Vercel → VPS portability (prepared, no VPS provisioned)

## Architecture and safety boundary

Use the existing GitHub repository and existing Supabase project. Vercel Preview may share the sensitive application database, but sharing never grants access: restricted non-owner/NOBYPASSRLS roles, active membership, tenant/estate/customer ownership and assignment checks remain mandatory. No second project, demo database, demo accounts or paid service is required.

The current published checkpoint is an **audit-only shell**, not the full six-principal data application. Its root proxy denies every mutation and data API on every host; it includes no database/provider client. The engineering application's `WASTEPAY_DEPLOYMENT_MODE=audit` fence also blocks pool construction. Vercel Preview cannot disable that fence through a normal-mode flag. Full data access must not be opened merely because a deployment built successfully.

## Build and runtime separation

- Next.js standalone output is supported outside Vercel; no Vercel KV, Blob or cron dependency is introduced.
- `Dockerfile` builds from a strict `.dockerignore` allowlist. No signing/database secret ARG, `.env`, SQLite DB, operational export, backup or private media is a build input. Prisma generation uses an unreachable loopback URL; no migration, seed or DB push runs in the image.
- Runtime is non-root UID/GID 1001, read-only filesystem, dropped capabilities and bounded logs. The entrypoint independently rejects public uploads and public-tree symlinks on the **actual runtime mount** before starting Next.
- The app listens on loopback port 3000 at the host. Optional Caddy profile `edge` terminates TLS for the approved hostname, rejects legacy upload paths, forwards trusted host headers and supports streaming. Do not expose port 3000 publicly or treat URL rewrites as origin isolation.
- Only five reviewed generic SVG assets are admitted by the container context. Brand assets require separate review; do not copy an entire historical public directory.

## Environment and persistent data

Copy `deploy/runtime.env.example` to an operator-controlled `.env.runtime` outside Git, permissions 0600. Set a public approved `WASTEPAY_HOST` for Compose interpolation. Keep audit mode until restricted role credentials, RLS and ownership have been verified. Do not copy the owner/BYPASSRLS `DATABASE_URL` into role-specific variables to make startup succeed. Do not supply a service-role key as a database or authorization workaround.

Use distinct strong runtime signing/encryption secrets from a secret store. `NEXT_PUBLIC_*` values are public/build-time; never place a key, customer record or credential in them. A deployment's server-action encryption key must be consistent across replicas/build promotion; rotate intentionally. Start with one app instance to avoid cross-instance cache and job coordination assumptions.

Volumes:
- `next_cache`: Next runtime cache; never cache customer responses publicly. Sensitive routes remain private/no-store.
- `private_media`: approved private archive only, not a public mount. A volume does not establish historical ownership. Production media stays disabled until an approved private backend, scoped access, ACL and resource linkage are verified. Vercel ephemeral disk is not durable media storage.
- `caddy_data`/`caddy_config`: private TLS state, not customer uploads.

`/api/health` is **liveness only**, explicitly `database: not-checked`. It is not authorization, RLS or readiness evidence. Monitor scoped application readiness separately without exposing customer details or DB error messages.

## Jobs and scheduling

The `jobs` profile is disabled by default. `deploy/run-billing-job.mjs` runs one authenticated internal HTTP request, refuses Preview/audit mode, external origins and redirects, never logs tokens/response bodies, and never automatically retries an ambiguous financial result. `.env.job` contains only the job-specific secret/settings; keep it outside Git at 0600.

Do not enable billing, payment settlement, WhatsApp, notification or import jobs until owner-approved scheduling and the endpoint's locking/idempotency/reconciliation/egress are verified. No job was executed against the existing database. A future systemd timer or existing scheduler can run the same container once; only one scheduler may be active during Vercel→VPS cutover. Long-lived workers must use their own restricted DB role, durable queue/outbox and deduplication; do not simulate them with in-process timers in a web replica. This remains a security/financial acceptance item, not a completed worker rollout.

## Operator sequence (future approved host only)

1. Check out only the reviewed clean publication revision. Do not build/publish the engineering tree or the unreviewed files retained in its publication worktree.
2. Review `docker compose config` with the approved hostname and secret files, without pasting resolved secrets into logs/chat. Build the image with no real env files or credentials in its context.
3. Start in audit mode without `edge` or `jobs`; verify liveness, deny responses, runtime filesystem/UID, no unsafe mounts, and absence of customer data/credentials in image history and bundles.
4. After approvals, configure DNS/TLS and enable `edge`; verify raw-IP/host rejection, request limits, encoded upload paths, anonymous/private media access, CSRF and six-principal direct API checks.
5. Open only individually verified data capabilities. Run destructive/concurrency tests on disposable local PostgreSQL, never on the sensitive existing database.

## Backup, recovery and rollback before any risky migration

No backup or migration has been executed. Before owner approval/application:

- Confirm the exact existing project/database and all current consumers using metadata only. Obtain an approved consistent backup of schema/data plus a separate manifest of roles/grants/policies and private storage ownership/object checksums. Do not assume Free tier includes PITR or buy it without permission.
- Use an approved backup principal and protected password/service files, not credentials in command arguments. A tenant-restricted/partial dump is **not** a complete backup; do not use `--enable-row-security` to hide omissions. Store encrypted backups outside Git, application/public paths and deployment artifacts, with access/retention documented.
- Prove restore to a disposable local PostgreSQL instance first. Inspect integrity, tenant links, balances, historical contracts/ledger and private object reconciliation. Never restore over the existing database as a test.
- Prepare explicit forward and rollback SQL and availability effects of restricted roles/RLS. Nullable additive changes should be compatible with the prior app; any constraint validation/backfill/ownership decision is a separately reviewed change. A Git rollback does not roll back database state.
- Record pre/post schema checksums, expected row/ledger invariants and a stop/reconciliation procedure. Preserve MITRA 5%, WASTEPAY 10%, 12-month anti-gaming and historical contracts. No automatic migration on container startup.
- For application rollback retain the previous reviewed image/tag, compatible env and private volumes; drain requests for 30 seconds. Never roll back by removing RLS, granting owner/service-role runtime access, deleting volumes or resetting data.

## Verification limits

Node unit tests cover runtime origin rejection and disabled/bounded job execution with mocked HTTP only. The audit checkpoint completed a clean local production Next build and HTTP smoke tests. Docker/Caddy are not installed in this runner, so no container-engine, Caddy TLS, VPS provisioning, restore or live worker test is claimed. Production and `main` remain untouched.
