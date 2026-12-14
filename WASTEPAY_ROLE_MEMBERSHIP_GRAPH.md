# WASTEPAY_ROLE_MEMBERSHIP_GRAPH.md

**PostgreSQL 17/18 Role Graph, Attributes, Membership Edges, and Trust Boundaries**

## 1. Root Cause of Phase 5 PG 18 `SET ROLE` Failure (P0-03)

On PostgreSQL 16+, granting a group with `WITH INHERIT TRUE, SET FALSE` does **not** allow `SET ROLE` to transitive targets unless the login principal holds a `SET TRUE` membership chain. When `app_runtime_login` held `wastepay_app_runtime` with `SET FALSE`, `SET LOCAL ROLE wastepay_driver_read` failed with `42501 permission denied to set role "wastepay_driver_read"` even though `wastepay_app_runtime` had `SET TRUE` on `wastepay_driver_read`.

## 2. Remediated Minimal Graph (`03_P0_03_ROLE_MEMBERSHIP_REMEDIATION.sql`)

```mermaid
flowchart LR
  app_runtime_login -->|"INHERIT TRUE, SET FALSE, ADMIN FALSE"| wastepay_app_runtime
  app_runtime_login -->|"INHERIT FALSE, SET TRUE, ADMIN FALSE"| wastepay_customer_read
  app_runtime_login -->|"INHERIT FALSE, SET TRUE, ADMIN FALSE"| wastepay_operations_read
  app_runtime_login -->|"INHERIT FALSE, SET TRUE, ADMIN FALSE"| wastepay_cashier_read
  app_runtime_login -->|"INHERIT FALSE, SET TRUE, ADMIN FALSE"| wastepay_driver_read
  app_identity_login -->|"INHERIT TRUE, SET FALSE, ADMIN FALSE"| wastepay_identity
  app_admin_login -->|"INHERIT TRUE, SET FALSE, ADMIN FALSE"| wastepay_admin
  app_core_login -->|"INHERIT TRUE, SET FALSE, ADMIN FALSE"| wastepay_core
  app_worker_login -->|"INHERIT TRUE, SET FALSE, ADMIN FALSE"| wastepay_worker
```

## 3. Live PostgreSQL 18.7 `pg_roles` Matrix (`16` Roles)

| Role | `CANLOGIN` | `INHERIT` | `SUPERUSER` | `BYPASSRLS` | `CREATEROLE` | `CREATEDB` | `REPLICATION` |
|---|---|---|---|---|---|---|---|
| `app_admin_login` | `True` | `True` | `False` | `False` | `False` | `False` | `False` |
| `app_core_login` | `True` | `True` | `False` | `False` | `False` | `False` | `False` |
| `app_identity_login` | `True` | `True` | `False` | `False` | `False` | `False` | `False` |
| `app_runtime_login` | `True` | `True` | `False` | `False` | `False` | `False` | `False` |
| `app_worker_login` | `True` | `True` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_admin` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_app_runtime` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_authorizer` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_cashier_read` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_core` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_customer_read` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_driver_read` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_identity` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_migration` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_operations_read` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |
| `wastepay_worker` | `False` | `False` | `False` | `False` | `False` | `False` | `False` |

## 4. Live PostgreSQL 18.7 `pg_auth_members` Edges (`9` Edges)

| Granted Role | Member | `INHERIT` | `SET` | `ADMIN` |
|---|---|---|---|---|
| `wastepay_admin` | `app_admin_login` | `True` | `False` | `False` |
| `wastepay_app_runtime` | `app_runtime_login` | `True` | `False` | `False` |
| `wastepay_cashier_read` | `app_runtime_login` | `False` | `True` | `False` |
| `wastepay_core` | `app_core_login` | `True` | `False` | `False` |
| `wastepay_customer_read` | `app_runtime_login` | `False` | `True` | `False` |
| `wastepay_driver_read` | `app_runtime_login` | `False` | `True` | `False` |
| `wastepay_identity` | `app_identity_login` | `True` | `False` | `False` |
| `wastepay_operations_read` | `app_runtime_login` | `False` | `True` | `False` |
| `wastepay_worker` | `app_worker_login` | `True` | `False` | `False` |

## 5. Honest Trust Boundary Disclosure

- **Protection against application/ORM bugs & accidental privilege leakage:** Verified. Under `app_runtime_login`, `pg_has_role(current_user, 'wastepay_driver_read', 'USAGE')` is `false` (no ambient scoped rights), and `SET LOCAL ROLE wastepay_driver_read` works cleanly inside transactions while `SET LOCAL ROLE wastepay_migration`, `wastepay_authorizer`, `wastepay_identity`, `wastepay_core`, `wastepay_admin`, `wastepay_worker` are all rejected (`42501`).
- **Compromised runtime credential limit (NOT claimed immune):** Because `app_runtime_login` authenticates as the pooled runtime role and application-controlled session GUCs (`app.current_tenant_id`, `app.actor_user_id`, `app.actor_role`, `app.current_estate_id`) are set via `set_config(..., true)`, a compromise of the `app_runtime_login` connection string itself or arbitrary SQL injection on that connection can invoke `RESET ROLE` / `set_config` for tenants readable by `wastepay_app_runtime` (though still 100% blocked from DML writes, DDL, `User.password`, `wastepay_migration`, `wastepay_authorizer`, and `cutover_receipt` modification). Per-request connection context reset across `COMMIT`, `ROLLBACK`, SQL errors, and pooled checkouts is verified.
