-- Narrow customer-identity database adapter primitives.
-- This migration creates no credentials and does not enable a LOGIN role.
-- A customer operator must separately provision authentication for the dedicated
-- role through the customer's approved secret/IAM database-access process.

-- The no-login role is provisioned by the reviewed database security bootstrap.
-- Its authentication method must be configured separately by the customer.
GRANT USAGE ON SCHEMA trademate_private TO trademate_identity;

ALTER TABLE public.auth_login_challenges
  ADD COLUMN IF NOT EXISTS password_hash_snapshot TEXT;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'auth_login_challenges_password_hash_snapshot_length'
      AND conrelid = 'public.auth_login_challenges'::regclass
  ) THEN
    ALTER TABLE public.auth_login_challenges
      ADD CONSTRAINT auth_login_challenges_password_hash_snapshot_length
      CHECK (password_hash_snapshot IS NULL OR pg_catalog.length(password_hash_snapshot) BETWEEN 20 AND 512);
  END IF;
END
$constraint$;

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

  INSERT INTO public.auth_login_challenges (user_id, token_hash, expires_at, password_hash_snapshot)
  VALUES (p_user_id, p_challenge_hash, pg_catalog.now() + INTERVAL '5 minutes', p_verified_password_hash)
  RETURNING expires_at INTO challenge_expiry;

  RETURN QUERY SELECT challenge_expiry;
END;
$function$;

CREATE OR REPLACE FUNCTION trademate_private.complete_totp_login(
  p_challenge_hash TEXT,
  p_matched_counter BIGINT,
  p_session_token_hash TEXT,
  p_session_expires_at TIMESTAMPTZ,
  p_ip_address TEXT,
  p_user_agent TEXT
)
RETURNS TABLE (
  verified_user_id UUID,
  verified_email TEXT,
  verified_display_name TEXT,
  verified_country_code TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  challenge public.auth_login_challenges%ROWTYPE;
  account public.users%ROWTYPE;
  security_state public.user_auth_security%ROWTYPE;
BEGIN
  IF p_challenge_hash IS NULL
     OR p_challenge_hash !~ '^[0-9a-f]{64}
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

     OR p_matched_counter IS NULL
     OR p_matched_counter < 0
     OR p_session_token_hash IS NULL
     OR p_session_token_hash !~ '^[0-9a-f]{64}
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

     OR p_session_expires_at IS NULL
     OR p_session_expires_at <= pg_catalog.now()
     OR p_session_expires_at > pg_catalog.now() + INTERVAL '8 days'
     OR (p_ip_address IS NOT NULL AND pg_catalog.length(p_ip_address) > 128)
     OR (p_user_agent IS NOT NULL AND pg_catalog.length(p_user_agent) > 500) THEN
    RETURN;
  END IF;

  SELECT c.*
  INTO challenge
  FROM public.auth_login_challenges AS c
  JOIN public.user_credentials AS credentials ON credentials.user_id = c.user_id
  WHERE c.token_hash = p_challenge_hash
    AND c.expires_at > pg_catalog.now()
    AND c.consumed_at IS NULL
    AND c.attempts < 5
    AND (c.password_hash_snapshot IS NULL OR c.password_hash_snapshot = credentials.password_hash)
  FOR UPDATE OF c, credentials;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT u.*
  INTO account
  FROM public.users AS u
  WHERE u.id = challenge.user_id
    AND u.status = 'active'
    AND u.email_verified_at IS NOT NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT s.*
  INTO security_state
  FROM public.user_auth_security AS s
  WHERE s.user_id = account.id
    AND s.totp_enabled = true
  FOR UPDATE;

  IF NOT FOUND
     OR (security_state.last_totp_counter IS NOT NULL
         AND security_state.last_totp_counter >= p_matched_counter) THEN
    RETURN;
  END IF;

  UPDATE public.user_auth_security
  SET last_totp_counter = p_matched_counter,
      updated_at = pg_catalog.now()
  WHERE user_id = account.id
    AND totp_enabled = true
    AND (last_totp_counter IS NULL OR last_totp_counter < p_matched_counter);

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.auth_login_challenges
  SET consumed_at = pg_catalog.now()
  WHERE id = challenge.id
    AND consumed_at IS NULL
    AND attempts < 5;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Two-factor challenge was consumed concurrently.';
  END IF;

  INSERT INTO public.user_sessions (
    user_id, token_hash, expires_at, ip_address, user_agent
  )
  VALUES (
    account.id, p_session_token_hash, p_session_expires_at, p_ip_address, p_user_agent
  );

  INSERT INTO public.user_notifications (
    user_id, category, title, body, icon, action_url
  )
  VALUES (
    account.id,
    'System',
    'New sign-in',
    'A sign-in to your TradeMate account was completed. If this was not you, review your active sessions and secure your account.',
    'shield-check',
    '/settings/security'
  );

  INSERT INTO public.audit_events (
    actor_user_id, event_type, entity_type, entity_id, metadata
  )
  VALUES (
    account.id, 'auth.login_succeeded', 'user', account.id, '{}'::jsonb
  );

  RETURN QUERY
  SELECT account.id, account.email, account.display_name, account.country_code::TEXT;
END;
$function$;

REVOKE ALL ON FUNCTION trademate_private.complete_totp_login(
  TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT
) FROM PUBLIC;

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
