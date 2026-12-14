-- LOCAL VALIDATION ONLY — NOT APPROVED FOR PRODUCTION
-- Generated/reviewed for Phase 6 local disposable PostgreSQL remediation only.
-- Purpose: Remediate P0-03 minimal PG 17/18 role membership graph (fix SET ROLE for scoped readers without cross-group escalation).
-- Prerequisites: Disposable local PG; CREATEROLE or superuser in local test cluster; set wastepay.local_remediation = 'local-only-p0'.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('wastepay.local_remediation', true) IS DISTINCT FROM 'local-only-p0' THEN
    RAISE EXCEPTION 'Refusing execution without wastepay.local_remediation = local-only-p0';
  END IF;
END $$;

-- Harden all 11 group roles to NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION
DO $$
DECLARE
  grp text;
BEGIN
  FOREACH grp IN ARRAY ARRAY[
    'wastepay_app_runtime','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker',
    'wastepay_migration','wastepay_authorizer',
    'wastepay_customer_read','wastepay_operations_read','wastepay_cashier_read','wastepay_driver_read'
  ]
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = grp) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION', grp);
    ELSE
      EXECUTE format('ALTER ROLE %I NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION', grp);
    END IF;
  END LOOP;
END $$;

-- Prevent app_runtime_login from escalating into migration/authorizer/identity/core/admin/worker;
-- Grant wastepay_app_runtime with INHERIT TRUE, SET FALSE and scoped reader roles directly with INHERIT FALSE, SET TRUE, ADMIN FALSE.
DO $$
DECLARE
  forbidden text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime_login') THEN
    ALTER ROLE app_runtime_login INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
    FOREACH forbidden IN ARRAY ARRAY[
      'wastepay_migration','wastepay_authorizer','wastepay_identity','wastepay_admin','wastepay_core','wastepay_worker',
      'pg_read_all_data','pg_write_all_data','pg_read_server_files','pg_write_server_files','pg_execute_server_program'
    ]
    LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = forbidden) THEN
        EXECUTE format('REVOKE %I FROM app_runtime_login', forbidden);
      END IF;
    END LOOP;
    GRANT wastepay_app_runtime TO app_runtime_login WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;
    GRANT wastepay_customer_read TO app_runtime_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
    GRANT wastepay_operations_read TO app_runtime_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
    GRANT wastepay_cashier_read TO app_runtime_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
    GRANT wastepay_driver_read TO app_runtime_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
    ALTER ROLE app_runtime_login SET statement_timeout = '10000';
  END IF;
END $$;

-- Keep wastepay_*_read on wastepay_app_runtime NO-SET or revoked so runtime group itself is not transitive escalation vector;
-- Scoped logins bind 1:1 with INHERIT TRUE, SET FALSE, ADMIN FALSE when dedicated logins exist.
DO $$
DECLARE
  pair text[];
BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ['app_identity_login','wastepay_identity'],
    ['app_admin_login','wastepay_admin'],
    ['app_core_login','wastepay_core'],
    ['app_worker_login','wastepay_worker']
  ]
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = pair[1]) THEN
      EXECUTE format('ALTER ROLE %I INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION', pair[1]);
      EXECUTE format('GRANT %I TO %I WITH INHERIT TRUE, SET FALSE, ADMIN FALSE', pair[2], pair[1]);
      EXECUTE format('ALTER ROLE %I SET statement_timeout = ''10000''', pair[1]);
    END IF;
  END LOOP;
END $$;

COMMIT;
