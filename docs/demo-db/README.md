# Isolated PostgreSQL / Supabase Demo Database Package

> **STRICT ISOLATION GUARANTEE**: All SQL scripts and seed scripts in this package are strictly scoped for a dedicated **Demo** PostgreSQL / Supabase project referenced by `WASTEPAY_DEMO_DATABASE_URL` when `WASTEPAY_APP_MODE=demo`. **NEVER** run any script here against real Production `DATABASE_URL` / operational Supabase.

## Package Contents

- [`01_roles_and_schema.sql`](./01_roles_and_schema.sql) — Creates `wastepay_demo_authorizer`, `wastepay_demo_runtime` (`NOBYPASSRLS`), `wastepay_demo_reset`, `wastepay_authz` schema, and column-level restrictions on `TenantPaymentConfig`.
- [`02_rls_and_estate_policies.sql`](./02_rls_and_estate_policies.sql) — Enforces fail-closed `ENABLE` + `FORCE ROW LEVEL SECURITY` using `app.current_tenant_id`, `app.current_estate_id`, and `app.actor_role` across tenants, estates, houses, billing, commission ledgers, payouts, and pickup tasks.
- [`03_global_reset_function.sql`](./03_global_reset_function.sql) — Installs `wastepay_authz.demo_global_reset()` with PostgreSQL transaction advisory locking (`pg_advisory_xact_lock(9021091)`) for atomic cross-instance demo resets.
- [`04_rollback.sql`](./04_rollback.sql) — Cleanly removes `wp_demo_*` RLS policies, drops `wastepay_authz`, and revokes demo runtime role grants.
- [`../../scripts/seed-demo.mjs`](../../scripts/seed-demo.mjs) — Idempotent synthetic data seeder (3 tenants, 6 demo accounts `9001..9006` with disabled DB password hashes, 4 estates, 40 customers with `MITRA 5%` / `WASTEPAY 10%` rates, invoices, payments, ledger entries, payouts, routes, pickups, complaints, and sequence sync).

## Initialization Procedure (Requires Owner Approval & Dedicated Demo Project)

1. Push Prisma schema to the dedicated demo PostgreSQL project (do **not** reuse `DATABASE_URL`):
   ```bash
   WASTEPAY_APP_MODE=demo WASTEPAY_DEMO_DATABASE_URL="postgresql://..." \
     npx prisma db push --schema=prisma/schema.prisma
   ```
2. Apply SQL scripts **in order** inside transactions with the explicit isolation guard:
   ```bash
   psql "$WASTEPAY_DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 \
     -c "SET wastepay.demo_db_init = 'isolated-demo-only';" \
     -f docs/demo-db/01_roles_and_schema.sql \
     -f docs/demo-db/02_rls_and_estate_policies.sql \
     -f docs/demo-db/03_global_reset_function.sql
   ```
3. Seed synthetic demo data idempotently:
   ```bash
   WASTEPAY_APP_MODE=demo WASTEPAY_DEMO_DATABASE_URL="postgresql://..." \
     node scripts/seed-demo.mjs
   ```
4. Configure Vercel `wastepay-demo` (Production Demo only):
   - Set `WASTEPAY_DEMO_DATABASE_URL` to the `wastepay_demo_runtime` role connection string.
   - Never set live `DATABASE_URL` or live Duitku / Fonnte / WhatsApp keys on `wastepay-demo`.

## Atomic Global Reset Across Serverless Instances

Process-local in-memory storage resets independently per warm serverless container; therefore hosted `POST /api/auth/demo-reset` currently stays disabled (`403`) until backed by this database. Once enabled with `WASTEPAY_DEMO_DATABASE_URL`:
1. Acquire `wastepay_authz.demo_global_reset()` under `pg_advisory_xact_lock(9021091)`.
2. Clear tables & reset identity sequences atomically.
3. Run the deterministic idempotent seed routine (`scripts/seed-demo.mjs`).

## Rollback

```bash
psql "$WASTEPAY_DEMO_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -c "SET wastepay.demo_db_init = 'isolated-demo-only';" \
  -f docs/demo-db/04_rollback.sql
```
