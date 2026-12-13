DO $$
DECLARE
  app_role RECORD;
  migrator_role RECORD;
  worker_role RECORD;
  identity_role RECORD;
  identity_login_role RECORD;
BEGIN
  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin, rolinherit
  INTO app_role
  FROM pg_roles WHERE rolname = 'trademate_app';

  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin, rolinherit
  INTO migrator_role
  FROM pg_roles WHERE rolname = 'trademate_migrator';

  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin, rolinherit
  INTO worker_role
  FROM pg_roles WHERE rolname = 'trademate_worker';

  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin, rolinherit
  INTO identity_role
  FROM pg_roles WHERE rolname = 'trademate_identity';

  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin, rolinherit
  INTO identity_login_role
  FROM pg_roles WHERE rolname = 'trademate_identity_login';

  IF app_role IS NULL OR migrator_role IS NULL OR worker_role IS NULL OR identity_role IS NULL OR identity_login_role IS NULL THEN
    RAISE EXCEPTION 'TradeMate database roles were not created.';
  END IF;

  IF app_role.rolsuper OR app_role.rolcreatedb OR app_role.rolcreaterole OR app_role.rolbypassrls OR NOT app_role.rolcanlogin OR app_role.rolinherit THEN
    RAISE EXCEPTION 'trademate_app has excessive role attributes.';
  END IF;

  IF migrator_role.rolsuper OR migrator_role.rolcreatedb OR migrator_role.rolcreaterole OR migrator_role.rolbypassrls OR NOT migrator_role.rolcanlogin OR migrator_role.rolinherit THEN
    RAISE EXCEPTION 'trademate_migrator has excessive role attributes.';
  END IF;

  IF worker_role.rolsuper OR worker_role.rolcreatedb OR worker_role.rolcreaterole OR worker_role.rolbypassrls OR NOT worker_role.rolcanlogin OR worker_role.rolinherit THEN
    RAISE EXCEPTION 'trademate_worker has excessive role attributes.';
  END IF;

  IF identity_role.rolsuper OR identity_role.rolcreatedb OR identity_role.rolcreaterole
     OR identity_role.rolbypassrls OR identity_role.rolcanlogin OR identity_role.rolinherit THEN
    RAISE EXCEPTION 'trademate_identity must remain a least-privilege NOLOGIN role until separately provisioned.';
  END IF;

  IF identity_login_role.rolsuper OR identity_login_role.rolcreatedb OR identity_login_role.rolcreaterole
     OR identity_login_role.rolbypassrls OR NOT identity_login_role.rolcanlogin OR identity_login_role.rolinherit THEN
    RAISE EXCEPTION 'trademate_identity_login must be a NOINHERIT, least-privilege LOGIN principal.';
  END IF;
  IF NOT pg_has_role('trademate_identity_login', 'trademate_identity', 'MEMBER')
     OR NOT has_database_privilege('trademate_identity_login', current_database(), 'CONNECT')
     OR has_table_privilege('trademate_identity_login', 'public.users', 'SELECT')
     OR has_table_privilege('trademate_identity_login', 'public.user_credentials', 'SELECT')
     OR has_table_privilege('trademate_identity_login', 'public.user_auth_security', 'SELECT')
     OR has_table_privilege('trademate_identity_login', 'public.auth_login_challenges', 'SELECT')
     OR has_table_privilege('trademate_identity_login', 'public.user_sessions', 'SELECT') THEN
    RAISE EXCEPTION 'trademate_identity_login must authenticate only to assume the restricted identity role, with no direct application-table access.';
  END IF;

  IF NOT has_schema_privilege('trademate_identity', 'trademate_private', 'USAGE')
     OR has_schema_privilege('trademate_identity', 'public', 'CREATE')
     OR has_table_privilege('trademate_identity', 'public.users', 'SELECT')
     OR has_table_privilege('trademate_identity', 'public.user_credentials', 'SELECT')
     OR has_table_privilege('trademate_identity', 'public.user_auth_security', 'SELECT')
     OR has_table_privilege('trademate_identity', 'public.auth_login_challenges', 'SELECT')
     OR has_table_privilege('trademate_identity', 'public.user_sessions', 'SELECT') THEN
    RAISE EXCEPTION 'trademate_identity must use scoped private functions and have no direct application-table access.';
  END IF;

  -- Bootstrap is intentionally allowed before migrations 063+; only assert
  -- customer-Identity operations once each corresponding function exists.
  IF NOT has_function_privilege('trademate_identity', 'trademate_private.resolve_password_login_credentials(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_identity', 'trademate_private.resolve_totp_login_challenge(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_identity', 'trademate_private.record_totp_login_failure(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_identity', 'trademate_private.resolve_presented_session(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_identity', 'trademate_private.logout_presented_session(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_identity is missing a reviewed authentication/MFA function grant.';
  END IF;

  IF to_regprocedure('trademate_private.issue_customer_identity_password_login_session(uuid,text,text,timestamptz,text,text)') IS NOT NULL
     AND NOT has_function_privilege('trademate_identity', 'trademate_private.issue_customer_identity_password_login_session(uuid,text,text,timestamp with time zone,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_identity is missing the customer password-session function grant.';
  END IF;
  IF to_regprocedure('trademate_private.resolve_customer_identity(uuid)') IS NOT NULL
     AND NOT has_function_privilege('trademate_identity', 'trademate_private.resolve_customer_identity(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_identity is missing the customer identity resolver grant.';
  END IF;
  IF to_regprocedure('trademate_private.resolve_customer_identity_session(text)') IS NOT NULL
     AND NOT has_function_privilege('trademate_identity', 'trademate_private.resolve_customer_identity_session(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_identity is missing the customer identity session resolver grant.';
  END IF;
  IF to_regprocedure('trademate_private.issue_customer_identity_totp_challenge(uuid,text,text)') IS NOT NULL
     AND NOT has_function_privilege('trademate_identity', 'trademate_private.issue_customer_identity_totp_challenge(uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_identity is missing the customer TOTP challenge grant.';
  END IF;
  IF to_regprocedure('trademate_private.complete_customer_identity_totp_login(text,bigint,text,timestamptz,text,text)') IS NOT NULL
     AND NOT has_function_privilege('trademate_identity', 'trademate_private.complete_customer_identity_totp_login(text,bigint,text,timestamp with time zone,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_identity is missing the customer TOTP completion grant.';
  END IF;
  IF has_function_privilege('trademate_identity', 'trademate_private.issue_password_login_session(uuid,text,text,timestamp with time zone,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_identity must not execute the general application password-session function.';
  END IF;

  IF to_regclass('trademate_private.rls_context_hmac_keys') IS NOT NULL THEN
    IF has_table_privilege('trademate_app', 'trademate_private.rls_context_hmac_keys', 'SELECT')
       OR has_table_privilege('trademate_app', 'trademate_private.rls_context_hmac_keys', 'INSERT')
       OR has_table_privilege('trademate_app', 'trademate_private.rls_context_hmac_keys', 'UPDATE')
       OR has_table_privilege('trademate_app', 'trademate_private.rls_context_hmac_keys', 'DELETE') THEN
      RAISE EXCEPTION 'trademate_app must not read or mutate the private RLS HMAC verifier key.';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_class AS relation
      JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      JOIN pg_catalog.pg_roles AS owner_role ON owner_role.oid = relation.relowner
      WHERE namespace.nspname = 'trademate_private'
        AND relation.relname = 'rls_context_hmac_keys'
        AND owner_role.rolname = 'trademate_migrator'
    ) THEN
      RAISE EXCEPTION 'The private RLS HMAC verifier key table must be owned by trademate_migrator.';
    END IF;
  END IF;

  IF NOT has_schema_privilege('trademate_migrator', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'trademate_migrator cannot create schema objects.';
  END IF;

  IF has_schema_privilege('trademate_app', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'trademate_app must not create schema objects.';
  END IF;

  IF NOT has_table_privilege('trademate_app', 'public.users', 'SELECT')
     OR has_table_privilege('trademate_app', 'public.user_sessions', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.user_sessions', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.user_sessions', 'DELETE')
     OR NOT has_table_privilege('trademate_app', 'public.marketplace_enquiries', 'UPDATE') THEN
    RAISE EXCEPTION 'trademate_app is missing required runtime table privileges.';
  END IF;

  IF has_table_privilege('trademate_app', 'public.user_sessions', 'SELECT')
     OR NOT has_column_privilege('trademate_app', 'public.user_sessions', 'user_id', 'SELECT')
     OR has_column_privilege('trademate_app', 'public.user_sessions', 'token_hash', 'SELECT') THEN
    RAISE EXCEPTION 'trademate_app must not read session bearer-token digests; only the user_id predicate column is available.';
  END IF;

  IF has_table_privilege('trademate_app', 'public.user_credentials', 'SELECT')
     OR NOT has_column_privilege('trademate_app', 'public.user_credentials', 'user_id', 'SELECT')
     OR has_column_privilege('trademate_app', 'public.user_credentials', 'password_hash', 'SELECT') THEN
    RAISE EXCEPTION 'trademate_app must not read password verifiers directly; only the user_id predicate column is available.';
  END IF;

  IF has_table_privilege('trademate_app', 'public.user_credentials', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.user_credentials', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.user_credentials', 'DELETE')
     OR has_table_privilege('trademate_app', 'public.user_credentials', 'TRUNCATE')
     OR has_table_privilege('trademate_app', 'public.user_credentials', 'REFERENCES')
     OR has_table_privilege('trademate_app', 'public.user_credentials', 'TRIGGER')
     OR has_column_privilege('trademate_app', 'public.user_credentials', 'user_id', 'INSERT')
     OR has_column_privilege('trademate_app', 'public.user_credentials', 'password_hash', 'INSERT')
     OR has_column_privilege('trademate_app', 'public.user_credentials', 'password_hash', 'UPDATE')
     OR has_column_privilege('trademate_app', 'public.user_credentials', 'updated_at', 'UPDATE') THEN
    RAISE EXCEPTION 'trademate_app must have no direct write access to user_credentials; passwords change only through scoped operations.';
  END IF;

  IF has_table_privilege('trademate_app', 'public.user_auth_security', 'SELECT')
     OR NOT has_column_privilege('trademate_app', 'public.user_auth_security', 'totp_enabled', 'SELECT')
     OR has_column_privilege('trademate_app', 'public.user_auth_security', 'totp_secret_encrypted', 'SELECT')
     OR has_table_privilege('trademate_app', 'public.auth_login_challenges', 'SELECT')
     OR has_table_privilege('trademate_app', 'public.auth_login_challenges', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.auth_login_challenges', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.auth_login_challenges', 'DELETE')
     OR has_column_privilege('trademate_app', 'public.password_reset_tokens', 'token_hash', 'SELECT')
     OR has_column_privilege('trademate_app', 'public.email_verification_codes', 'code_hash', 'SELECT')
     OR has_column_privilege('trademate_app', 'public.user_deletion_requests', 'cancellation_token_hash', 'SELECT')
     OR has_table_privilege('trademate_app', 'public.email_verification_codes', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.email_verification_codes', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.email_verification_codes', 'DELETE')
     OR has_table_privilege('trademate_app', 'public.password_reset_tokens', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.password_reset_tokens', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.password_reset_tokens', 'DELETE')
     OR has_table_privilege('trademate_app', 'public.user_deletion_requests', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.user_deletion_requests', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.user_deletion_requests', 'DELETE') THEN
    RAISE EXCEPTION 'trademate_app must not directly read authentication secrets or one-time token digests.';
  END IF;

  IF NOT has_table_privilege('trademate_app', 'public.audit_events', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.audit_events', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.audit_events', 'DELETE') THEN
    RAISE EXCEPTION 'audit_events must be append-only for the runtime role.';
  END IF;

  IF has_table_privilege('trademate_app', 'public.schema_migrations', 'SELECT')
     OR has_table_privilege('trademate_app', 'public.schema_migrations', 'INSERT')
     OR has_table_privilege('trademate_app', 'public.schema_migrations', 'UPDATE')
     OR has_table_privilege('trademate_app', 'public.schema_migrations', 'DELETE') THEN
    RAISE EXCEPTION 'trademate_app must not access schema_migrations.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'f', 'S', 'v', 'm')
      AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'trademate_app')
  ) THEN
    RAISE EXCEPTION 'trademate_app must not own database objects.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'users'
      AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'trademate_migrator')
  ) THEN
    RAISE EXCEPTION 'trademate_migrator must own application tables.';
  END IF;



  IF has_schema_privilege('trademate_worker', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'trademate_worker must not create schema objects.';
  END IF;

  IF NOT has_table_privilege('trademate_worker', 'public.users', 'SELECT')
     OR NOT has_table_privilege('trademate_worker', 'public.user_deletion_requests', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'email', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'phone_e164', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'display_name', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'preferred_locale', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'country_code', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'time_zone', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'status', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.users', 'updated_at', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.user_deletion_requests', 'cancellation_token_hash', 'UPDATE')
     OR NOT has_table_privilege('trademate_worker', 'public.user_sessions', 'DELETE')
     OR NOT has_table_privilege('trademate_worker', 'public.user_credentials', 'DELETE')
     OR NOT has_table_privilege('trademate_worker', 'public.user_preferences', 'DELETE')
     OR NOT has_table_privilege('trademate_worker', 'public.user_notifications', 'DELETE')
     OR NOT has_column_privilege('trademate_worker', 'public.user_sessions', 'user_id', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.user_credentials', 'user_id', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.user_preferences', 'user_id', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.user_notifications', 'user_id', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.support_ticket_messages', 'sender_user_id', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.support_ticket_messages', 'sender_type', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.support_ticket_messages', 'sender_user_id', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.support_ticket_messages', 'sender_type', 'UPDATE')
     OR NOT has_column_privilege('trademate_worker', 'public.marketplace_contracts', 'accepted_by_user_id', 'SELECT')
     OR NOT has_column_privilege('trademate_worker', 'public.marketplace_contracts', 'accepted_by_user_id', 'UPDATE')
     OR NOT has_table_privilege('trademate_worker', 'public.audit_events', 'INSERT') THEN
    RAISE EXCEPTION 'trademate_worker is missing required account-deletion privileges.';
  END IF;

  IF pg_get_serial_sequence('public.audit_events', 'id') IS NOT NULL
     AND NOT has_sequence_privilege(
       'trademate_worker',
       pg_get_serial_sequence('public.audit_events', 'id'),
       'USAGE'
     ) THEN
    RAISE EXCEPTION 'trademate_worker cannot allocate audit_events identifiers.';
  END IF;

  IF has_table_privilege('trademate_worker', 'public.audit_events', 'UPDATE')
     OR has_table_privilege('trademate_worker', 'public.audit_events', 'DELETE')
     OR has_table_privilege('trademate_worker', 'public.marketplace_enquiries', 'SELECT')
     OR has_table_privilege('trademate_worker', 'public.marketplace_enquiries', 'UPDATE') THEN
    RAISE EXCEPTION 'trademate_worker has excessive privileges.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'f', 'S', 'v', 'm')
      AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'trademate_worker')
  ) THEN
    RAISE EXCEPTION 'trademate_worker must not own database objects.';
  END IF;
  IF NOT has_schema_privilege('trademate_app', 'trademate_private', 'USAGE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.resolve_presented_session(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.touch_presented_session(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.list_presented_user_sessions(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.revoke_presented_user_session(text,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.logout_presented_session(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.revoke_other_presented_sessions(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.complete_password_reset(text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.issue_password_login_session(uuid,text,text,timestamp with time zone,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.complete_email_verification(text,text,text,timestamp with time zone,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.complete_totp_login(text,bigint,text,timestamp with time zone,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.resolve_totp_login_challenge(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.record_totp_login_failure(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.issue_totp_login_challenge(uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.begin_totp_enrollment(text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.resolve_totp_enrollment(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.complete_totp_enrollment(text,bigint)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.resolve_enabled_totp(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.disable_totp(text,bigint)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.current_presented_user_id()', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.resolve_password_login_credentials(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.resolve_presented_password_credentials(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.complete_account_deletion_cancellation(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.discard_password_reset_token(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.rollback_account_deletion_request(text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.register_password_account(text,text,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.change_presented_password(text,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.resend_email_verification_code(text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.issue_password_reset(text,text)', 'EXECUTE')
     OR NOT has_function_privilege('trademate_app', 'trademate_private.request_presented_account_deletion(text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'trademate_app must have the reviewed narrow session operations.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS acl
    WHERE n.nspname = 'trademate_private'
      AND acl.grantee = 0
      AND acl.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'No function in trademate_private may be executable by PUBLIC.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_default_acl d
    JOIN pg_roles r ON r.oid = d.defaclrole
    WHERE d.defaclobjtype = 'f'
      AND d.defaclnamespace = 0
      AND r.rolname = 'trademate_migrator'
      AND NOT EXISTS (
        SELECT 1
        FROM aclexplode(d.defaclacl) AS acl
        WHERE acl.grantee = 0
          AND acl.privilege_type = 'EXECUTE'
      )
  ) THEN
    RAISE EXCEPTION 'Expected global default function privileges to revoke PUBLIC execute for trademate_migrator.';
  END IF;

  -- Future application tables/sequences must not silently inherit runtime access.
  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    JOIN pg_roles owner_role ON owner_role.oid = d.defaclrole
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    WHERE owner_role.rolname = 'trademate_migrator'
      AND (d.defaclnamespace = 0 OR n.nspname = 'public')
      AND d.defaclobjtype = 'r'
      AND acl.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'trademate_app')
      AND acl.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
  ) THEN
    RAISE EXCEPTION 'Future public tables must not inherit privileges for trademate_app; add reviewed object-specific grants in migrations.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_default_acl d
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
    JOIN pg_roles owner_role ON owner_role.oid = d.defaclrole
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    WHERE owner_role.rolname = 'trademate_migrator'
      AND (d.defaclnamespace = 0 OR n.nspname = 'public')
      AND d.defaclobjtype = 'S'
      AND acl.grantee = (SELECT oid FROM pg_roles WHERE rolname = 'trademate_app')
      AND acl.privilege_type IN ('USAGE', 'SELECT', 'UPDATE')
  ) THEN
    RAISE EXCEPTION 'Future public sequences must not inherit privileges for trademate_app; add reviewed object-specific grants in migrations.';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'trademate_private'
      AND p.proname IN ('resolve_presented_session', 'touch_presented_session', 'list_presented_user_sessions', 'revoke_presented_user_session', 'logout_presented_session', 'revoke_other_presented_sessions', 'complete_password_reset', 'issue_password_login_session', 'complete_email_verification', 'complete_totp_login', 'resolve_totp_login_challenge', 'record_totp_login_failure', 'begin_totp_enrollment', 'resolve_totp_enrollment', 'complete_totp_enrollment', 'resolve_enabled_totp', 'disable_totp', 'resolve_password_login_credentials', 'resolve_presented_password_credentials', 'complete_account_deletion_cancellation', 'discard_password_reset_token', 'rollback_account_deletion_request', 'current_presented_user_id', 'issue_totp_login_challenge', 'register_password_account', 'change_presented_password', 'resend_email_verification_code', 'issue_password_reset', 'request_presented_account_deletion')
      AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=pg_catalog']
      AND pg_get_userbyid(p.proowner) = 'trademate_migrator'
  ) <> 29 THEN
    RAISE EXCEPTION 'Every core private session operation must be SECURITY DEFINER with a fixed safe search_path and migration-role owner.';
  END IF;

  -- Customer Identity migrations add five more SECURITY DEFINER functions.
  -- Count only functions that exist so this same assertion is valid before and
  -- after those migrations; a present but incorrectly secured function still
  -- fails the count.
  IF (
    SELECT count(*)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'trademate_private'
      AND p.proname IN ('issue_customer_identity_password_login_session', 'issue_customer_identity_totp_challenge', 'complete_customer_identity_totp_login', 'resolve_customer_identity', 'resolve_customer_identity_session')
      AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=pg_catalog']
      AND pg_get_userbyid(p.proowner) = 'trademate_migrator'
  ) <> (
    SELECT count(*)
    FROM unnest(ARRAY['issue_customer_identity_password_login_session', 'issue_customer_identity_totp_challenge', 'complete_customer_identity_totp_login', 'resolve_customer_identity', 'resolve_customer_identity_session']) AS expected(proname)
    WHERE EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'trademate_private' AND p.proname = expected.proname
    )
  ) THEN
    RAISE EXCEPTION 'Every installed customer Identity function must be SECURITY DEFINER with a fixed safe search_path and migration-role owner.';
  END IF;
END
$$;
