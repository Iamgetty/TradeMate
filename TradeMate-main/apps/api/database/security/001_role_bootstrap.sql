-- TradeMate PostgreSQL role bootstrap.
-- Run ONCE as the database administrator after creating the application,
-- migration and worker credentials. The dedicated trademate_identity role is
-- created as NOLOGIN; provision its login/IAM authentication separately only
-- after reviewing and approving the customer Identity integration.
-- Do not run this script against production until the API is ready to use
-- the split DATABASE_URL / MIGRATION_DATABASE_URL settings.
--
-- This script does not set or print passwords. Manage database credentials
-- through the approved AWS/RDS secret or IAM authentication process.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trademate_app') THEN
    CREATE ROLE trademate_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trademate_migrator') THEN
    CREATE ROLE trademate_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trademate_worker') THEN
    CREATE ROLE trademate_worker LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trademate_identity') THEN
    CREATE ROLE trademate_identity NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trademate_identity_login') THEN
    CREATE ROLE trademate_identity_login LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  GRANT trademate_identity TO trademate_identity_login;
END
$$;

-- RDS administrator roles cannot change SUPERUSER attributes. Roles created
-- above already have the required safe attributes; existing roles must be
-- verified, never "repaired" by attempting privileged ALTER ROLE operations.
DO $role_safety$
DECLARE
  role_record RECORD;
BEGIN
  FOR role_record IN
    SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls,
           rolcanlogin, rolinherit
    FROM pg_roles
    WHERE rolname IN ('trademate_app', 'trademate_migrator', 'trademate_worker')
  LOOP
    IF role_record.rolsuper
       OR role_record.rolcreatedb
       OR role_record.rolcreaterole
       OR role_record.rolbypassrls
       OR NOT role_record.rolcanlogin
       OR role_record.rolinherit THEN
      RAISE EXCEPTION
        'Role % has unsafe or unexpected attributes; refusing bootstrap without attempting privileged role changes.',
        role_record.rolname;
    END IF;
  END LOOP;
END
$role_safety$;

DO $identity_role_safety$
DECLARE role_record RECORD;
BEGIN
  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin, rolinherit
    INTO role_record
  FROM pg_roles
  WHERE rolname = 'trademate_identity';
  IF role_record.rolsuper
     OR role_record.rolcreatedb
     OR role_record.rolcreaterole
     OR role_record.rolbypassrls
     OR role_record.rolcanlogin
     OR role_record.rolinherit THEN
    RAISE EXCEPTION 'trademate_identity has unsafe role attributes; refusing bootstrap.';
  END IF;
END
$identity_role_safety$;

DO $identity_login_role_safety$
DECLARE role_record RECORD;
BEGIN
  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin, rolinherit
    INTO role_record
  FROM pg_roles
  WHERE rolname = 'trademate_identity_login';
  IF role_record.rolsuper
     OR role_record.rolcreatedb
     OR role_record.rolcreaterole
     OR role_record.rolbypassrls
     OR NOT role_record.rolcanlogin
     OR role_record.rolinherit THEN
    RAISE EXCEPTION 'trademate_identity_login must be a least-privilege NOINHERIT login role.';
  END IF;
  IF NOT pg_has_role('trademate_identity_login', 'trademate_identity', 'MEMBER') THEN
    RAISE EXCEPTION 'trademate_identity_login must be a member of the restricted trademate_identity role.';
  END IF;
END
$identity_login_role_safety$;

-- Permit the current administrator to transfer existing object ownership.
GRANT trademate_migrator TO CURRENT_USER;

DO $$
BEGIN
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO trademate_app, trademate_migrator, trademate_worker, trademate_identity, trademate_identity_login',
    current_database()
  );
END
$$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;

GRANT USAGE, CREATE ON SCHEMA public TO trademate_migrator;
GRANT USAGE ON SCHEMA public TO trademate_app;

-- The resolver migration runs before this bootstrap creates the runtime role.
-- Grant only the schema entry point and one narrowly scoped function here.
GRANT USAGE ON SCHEMA trademate_private TO trademate_app, trademate_identity;

-- PostgreSQL grants EXECUTE on newly created functions to PUBLIC by default.
-- Migrations run as trademate_migrator after this bootstrap, so close that
-- default for the private schema; each runtime operation must be granted
-- explicitly below after review.
ALTER DEFAULT PRIVILEGES FOR ROLE trademate_migrator
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

GRANT EXECUTE ON FUNCTION trademate_private.resolve_presented_session(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.touch_presented_session(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.list_presented_user_sessions(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.revoke_presented_user_session(TEXT, UUID) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.logout_presented_session(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.revoke_other_presented_sessions(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.complete_password_reset(TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.issue_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.complete_email_verification(TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.complete_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_totp_login_challenge(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.record_totp_login_failure(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.issue_totp_login_challenge(UUID, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.begin_totp_enrollment(TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_totp_enrollment(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.complete_totp_enrollment(TEXT, BIGINT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_enabled_totp(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.disable_totp(TEXT, BIGINT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_password_login_credentials(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_presented_password_credentials(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.complete_account_deletion_cancellation(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.discard_password_reset_token(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.rollback_account_deletion_request(TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.register_password_account(TEXT, TEXT, TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.change_presented_password(TEXT, TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.resend_email_verification_code(TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.issue_password_reset(TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.request_presented_account_deletion(TEXT, TEXT, TEXT) TO trademate_app;
GRANT EXECUTE ON FUNCTION trademate_private.current_presented_user_id() TO trademate_app;

-- The bootstrap can run either before or after customer-Identity migrations.
-- Grant only functions that already exist; migration 063 grants them when it
-- runs after an earlier bootstrap.
DO $identity_function_grants$
BEGIN
  IF to_regprocedure('trademate_private.resolve_password_login_credentials(text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_password_login_credentials(TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.issue_customer_identity_password_login_session(uuid,text,text,timestamptz,text,text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.issue_customer_identity_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.resolve_presented_session(text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_presented_session(TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.logout_presented_session(text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.logout_presented_session(TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.issue_customer_identity_totp_challenge(uuid,text,text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.resolve_totp_login_challenge(text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_totp_login_challenge(TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.record_totp_login_failure(text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.record_totp_login_failure(TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.complete_customer_identity_totp_login(text,bigint,text,timestamptz,text,text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.complete_customer_identity_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.resolve_customer_identity(uuid)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity(UUID) TO trademate_identity';
  END IF;
  IF to_regprocedure('trademate_private.resolve_customer_identity_session(text)') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) TO trademate_identity';
  END IF;
END
$identity_function_grants$;

-- Transfer application tables, sequences and views to the migration owner.
-- The app login must never own these objects.
DO $$
DECLARE
  object_record RECORD;
BEGIN
  FOR object_record IN
    SELECT c.relname, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'f', 'S', 'v', 'm')
    ORDER BY CASE
      WHEN c.relkind IN ('r', 'p', 'f') THEN 1
      WHEN c.relkind = 'S' THEN 2
      ELSE 3
    END
  LOOP
    IF object_record.relkind = 'S' THEN
      EXECUTE format('ALTER SEQUENCE public.%I OWNER TO trademate_migrator', object_record.relname);
    ELSIF object_record.relkind = 'v' THEN
      EXECUTE format('ALTER VIEW public.%I OWNER TO trademate_migrator', object_record.relname);
    ELSIF object_record.relkind = 'm' THEN
      EXECUTE format('ALTER MATERIALIZED VIEW public.%I OWNER TO trademate_migrator', object_record.relname);
    ELSIF object_record.relkind = 'f' THEN
      EXECUTE format('ALTER FOREIGN TABLE public.%I OWNER TO trademate_migrator', object_record.relname);
    ELSE
      EXECUTE format('ALTER TABLE public.%I OWNER TO trademate_migrator', object_record.relname);
    END IF;
  END LOOP;
END
$$;

ALTER SCHEMA public OWNER TO trademate_migrator;

-- The private schema and its SECURITY DEFINER functions must be owned by the
-- isolated migration role. This lets future migrations replace reviewed
-- functions without leaving them owned by the original administrator.
ALTER SCHEMA trademate_private OWNER TO trademate_migrator;
DO $private_table_owner$
BEGIN
  IF to_regclass('trademate_private.rls_context_hmac_keys') IS NOT NULL THEN
    ALTER TABLE trademate_private.rls_context_hmac_keys OWNER TO trademate_migrator;
  END IF;
END
$private_table_owner$;
DO $ownership$
DECLARE
  function_record RECORD;
BEGIN
  FOR function_record IN
    SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS identity_arguments
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'trademate_private'
      AND p.prokind = 'f'
  LOOP
    EXECUTE format(
      'ALTER FUNCTION %I.%I(%s) OWNER TO trademate_migrator',
      function_record.nspname,
      function_record.proname,
      function_record.identity_arguments
    );
  END LOOP;
END
$ownership$;

-- Runtime CRUD privileges. RLS policies will subsequently restrict rows.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO trademate_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO trademate_app;

-- Session bearer-token digests are never readable by the runtime login.
-- Session identity and metadata are exposed only through SECURITY DEFINER operations.
REVOKE SELECT ON TABLE public.user_sessions FROM trademate_app;
REVOKE SELECT ON TABLE public.user_credentials FROM trademate_app;
GRANT SELECT (user_id) ON TABLE public.user_credentials TO trademate_app;
-- Password verifiers are written only by the scoped register_password_account,
-- change_presented_password and complete_password_reset operations. The runtime
-- login has no direct write access to credentials.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_credentials FROM trademate_app;

-- Keep only non-secret authentication metadata readable by the API role.
REVOKE SELECT ON TABLE public.user_auth_security FROM trademate_app;
GRANT SELECT (user_id, totp_enabled, totp_confirmed_at)
  ON TABLE public.user_auth_security TO trademate_app;
REVOKE SELECT ON TABLE public.auth_login_challenges FROM trademate_app;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.auth_login_challenges FROM trademate_app;
REVOKE SELECT ON TABLE public.password_reset_tokens FROM trademate_app;
GRANT SELECT (user_id) ON TABLE public.password_reset_tokens TO trademate_app;
REVOKE SELECT ON TABLE public.email_verification_codes FROM trademate_app;
-- Verification/reset/deletion lifecycle writes are performed only by reviewed
-- SECURITY DEFINER functions; runtime CRUD grants above must not expose them.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.email_verification_codes FROM trademate_app;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.password_reset_tokens FROM trademate_app;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_deletion_requests FROM trademate_app;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.user_sessions FROM trademate_app;
GRANT SELECT (user_id) ON TABLE public.email_verification_codes TO trademate_app;
REVOKE SELECT ON TABLE public.user_deletion_requests FROM trademate_app;
GRANT SELECT (user_id) ON TABLE public.user_deletion_requests TO trademate_app;
GRANT SELECT (user_id) ON TABLE public.user_sessions TO trademate_app;

-- Audit and migration history are not mutable/readable by the runtime role.
REVOKE UPDATE, DELETE ON TABLE public.audit_events FROM trademate_app;
REVOKE ALL ON TABLE public.schema_migrations FROM trademate_app;

-- New tables and sequences must not silently inherit broad runtime access.
-- Each migration that introduces an application object must add an explicit,
-- reviewed grant for the API and/or worker after the object's data sensitivity
-- and call sites have been assessed. Existing object grants above are unchanged.
ALTER DEFAULT PRIVILEGES FOR ROLE trademate_migrator IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM trademate_app;
ALTER DEFAULT PRIVILEGES FOR ROLE trademate_migrator IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM trademate_app;

-- The runtime role is not an owner, schema creator, superuser or RLS bypass.


-- Narrow background-worker grants. The account-deletion worker must not use
-- the API role and must never mutate or delete audit history.
GRANT USAGE ON SCHEMA public TO trademate_worker;
GRANT SELECT ON TABLE public.users, public.user_deletion_requests TO trademate_worker;
GRANT UPDATE (email, phone_e164, display_name, preferred_locale, country_code, time_zone, status, updated_at)
  ON TABLE public.users TO trademate_worker;
GRANT UPDATE (cancellation_token_hash) ON TABLE public.user_deletion_requests TO trademate_worker;
GRANT DELETE ON TABLE public.user_sessions, public.user_credentials,
  public.user_preferences, public.user_notifications TO trademate_worker;
-- PostgreSQL also requires SELECT on columns referenced by DELETE/UPDATE predicates.
GRANT SELECT (user_id) ON TABLE public.user_sessions, public.user_credentials,
  public.user_preferences, public.user_notifications TO trademate_worker;
GRANT UPDATE (sender_user_id, sender_type) ON TABLE public.support_ticket_messages TO trademate_worker;
GRANT SELECT (sender_user_id) ON TABLE public.support_ticket_messages TO trademate_worker;
-- sender_type is read by the anonymisation CASE expression as well as updated.
GRANT SELECT (sender_type) ON TABLE public.support_ticket_messages TO trademate_worker;
GRANT UPDATE (accepted_by_user_id) ON TABLE public.marketplace_contracts TO trademate_worker;
GRANT SELECT (accepted_by_user_id) ON TABLE public.marketplace_contracts TO trademate_worker;
GRANT INSERT ON TABLE public.audit_events TO trademate_worker;

DO $$
DECLARE
  audit_sequence TEXT;
BEGIN
  audit_sequence := pg_get_serial_sequence('public.audit_events', 'id');
  IF audit_sequence IS NOT NULL THEN
    EXECUTE format('GRANT USAGE ON SEQUENCE %s TO trademate_worker', audit_sequence);
  END IF;
END
$$;
