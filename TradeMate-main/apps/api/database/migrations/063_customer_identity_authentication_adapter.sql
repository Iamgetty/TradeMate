-- Narrow customer-identity database adapter primitives.
-- This migration creates no credentials and does not enable a LOGIN role.
-- A customer operator must separately provision authentication for the dedicated
-- role through the customer's approved secret/IAM database-access process.

DO $role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    CREATE ROLE trademate_identity NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$role$;

DO $role_safety$
DECLARE r RECORD;
BEGIN
  SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolinherit
    INTO r FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity';
  IF r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolbypassrls OR r.rolinherit THEN
    RAISE EXCEPTION 'trademate_identity has unsafe role attributes; refusing to grant access.';
  END IF;
END
$role_safety$;

DO $database_grant$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO trademate_identity', current_database());
END
$database_grant$;
GRANT USAGE ON SCHEMA trademate_private TO trademate_identity;

CREATE OR REPLACE FUNCTION trademate_private.issue_customer_identity_totp_challenge(
  p_user_id UUID,
  p_verified_password_hash TEXT,
  p_challenge_hash TEXT
)
RETURNS TABLE (challenge_expires_at TIMESTAMPTZ)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  challenge_expiry TIMESTAMPTZ;
BEGIN
  IF p_user_id IS NULL
     OR p_verified_password_hash IS NULL
     OR pg_catalog.length(p_verified_password_hash) < 20
     OR pg_catalog.length(p_verified_password_hash) > 512
     OR p_challenge_hash IS NULL
     OR p_challenge_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  PERFORM 1
  FROM public.users AS u
  JOIN public.user_credentials AS c ON c.user_id = u.id
  JOIN public.user_auth_security AS s ON s.user_id = u.id
  WHERE u.id = p_user_id
    AND u.status = 'active'
    AND u.email_verified_at IS NOT NULL
    AND c.password_hash = p_verified_password_hash
    AND s.totp_enabled = true
    AND s.totp_secret_encrypted IS NOT NULL
  FOR UPDATE OF u, c, s;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.auth_login_challenges (user_id, token_hash, expires_at)
  VALUES (p_user_id, p_challenge_hash, pg_catalog.now() + INTERVAL '5 minutes')
  RETURNING expires_at INTO challenge_expiry;

  RETURN QUERY SELECT challenge_expiry;
END;
$function$;

CREATE OR REPLACE FUNCTION trademate_private.resolve_customer_identity(p_user_id UUID)
RETURNS TABLE (
  subject UUID,
  email TEXT,
  display_name TEXT,
  account_status TEXT,
  email_verified BOOLEAN,
  mfa_enabled BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT u.id, u.email, u.display_name, u.status,
         (u.email_verified_at IS NOT NULL),
         COALESCE(s.totp_enabled, false)
  FROM public.users AS u
  LEFT JOIN public.user_auth_security AS s ON s.user_id = u.id
  WHERE u.id = p_user_id
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION trademate_private.resolve_customer_identity_session(p_token_hash TEXT)
RETURNS TABLE (
  subject UUID,
  email TEXT,
  display_name TEXT,
  account_status TEXT,
  auth_time TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT u.id, u.email, u.display_name, u.status, s.created_at, s.expires_at
  FROM public.user_sessions AS s
  JOIN public.users AS u ON u.id = s.user_id
  WHERE p_token_hash ~ '^[0-9a-f]{64}$'
    AND s.token_hash = p_token_hash
    AND s.expires_at > statement_timestamp()
    AND u.status = 'active'
  LIMIT 1
$function$;

REVOKE ALL ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION trademate_private.resolve_customer_identity(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION trademate_private.resolve_password_login_credentials(TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.issue_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_presented_session(TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.logout_presented_session(TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_totp_login_challenge(TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.record_totp_login_failure(TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.complete_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity(UUID) TO trademate_identity;
GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) TO trademate_identity;

COMMENT ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) IS
  'Issues a five-minute TOTP login challenge only if the active, verified account still has the exact password hash verified by the first factor and TOTP remains enabled.';
COMMENT ON FUNCTION trademate_private.resolve_customer_identity(UUID) IS
  'Returns minimal identity and authentication-policy metadata to the dedicated customer Identity role; no password or MFA secret material is returned.';
COMMENT ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) IS
  'Resolves an active customer session by SHA-256 digest and returns only public identity fields and persisted session timestamps.';
