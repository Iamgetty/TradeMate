-- Narrow customer-identity database adapter primitives.
-- The no-login role is provisioned by the reviewed database security bootstrap.
-- Its authentication method must be configured separately by the customer.

DO $identity_grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA trademate_private TO trademate_identity';
  END IF;
END
$identity_grants$;

ALTER TABLE public.auth_login_challenges
  ADD COLUMN IF NOT EXISTS password_hash_snapshot TEXT;

CREATE OR REPLACE FUNCTION trademate_private.issue_customer_identity_password_login_session(
  p_user_id UUID,
  p_verified_password_hash TEXT,
  p_token_hash TEXT,
  p_expires_at TIMESTAMPTZ,
  p_ip_address TEXT,
  p_user_agent TEXT
)
RETURNS UUID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  mfa_enabled BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL
     OR p_verified_password_hash IS NULL
     OR pg_catalog.length(p_verified_password_hash) < 20
     OR pg_catalog.length(p_verified_password_hash) > 512
     OR p_token_hash IS NULL
     OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;

  PERFORM 1
  FROM public.users AS u
  JOIN public.user_credentials AS c ON c.user_id = u.id
  WHERE u.id = p_user_id
    AND u.status = 'active'
    AND u.email_verified_at IS NOT NULL
    AND c.password_hash = p_verified_password_hash
  FOR UPDATE OF u, c;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT sec.totp_enabled
    INTO mfa_enabled
  FROM public.user_auth_security AS sec
  WHERE sec.user_id = p_user_id
  FOR UPDATE;

  IF mfa_enabled THEN
    RETURN NULL;
  END IF;

  RETURN trademate_private.issue_password_login_session(
    p_user_id,
    p_verified_password_hash,
    p_token_hash,
    p_expires_at,
    p_ip_address,
    p_user_agent
  );
END;
$function$;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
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

CREATE OR REPLACE FUNCTION trademate_private.complete_customer_identity_totp_login(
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
  challenge_user_id UUID;
  password_hash_snapshot TEXT;
  current_password_hash TEXT;
BEGIN
  IF p_challenge_hash IS NULL OR p_challenge_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  SELECT c.user_id, c.password_hash_snapshot
  INTO challenge_user_id, password_hash_snapshot
  FROM public.auth_login_challenges AS c
  WHERE c.token_hash = p_challenge_hash
    AND c.expires_at > pg_catalog.now()
    AND c.consumed_at IS NULL
    AND c.attempts < 5
  FOR UPDATE;

  IF NOT FOUND OR password_hash_snapshot IS NULL THEN
    RETURN;
  END IF;

  SELECT credentials.password_hash
  INTO current_password_hash
  FROM public.user_credentials AS credentials
  WHERE credentials.user_id = challenge_user_id
  FOR UPDATE;

  IF NOT FOUND OR current_password_hash IS DISTINCT FROM password_hash_snapshot THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT *
  FROM trademate_private.complete_totp_login(
    p_challenge_hash,
    p_matched_counter,
    p_session_token_hash,
    p_session_expires_at,
    p_ip_address,
    p_user_agent
  );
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
REVOKE ALL ON FUNCTION trademate_private.complete_customer_identity_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION trademate_private.resolve_customer_identity(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) FROM PUBLIC;

REVOKE ALL ON FUNCTION trademate_private.issue_customer_identity_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC;
DO $identity_old_grant_revoke$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION trademate_private.issue_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM trademate_identity';
  END IF;
END
$identity_old_grant_revoke$;

DO $identity_function_grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_password_login_credentials(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.issue_customer_identity_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_presented_session(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.logout_presented_session(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_totp_login_challenge(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.record_totp_login_failure(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.complete_customer_identity_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity(UUID) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) TO trademate_identity';
  END IF;
END
$identity_function_grants$;

COMMENT ON FUNCTION trademate_private.issue_customer_identity_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) IS
  'Issues a password-only customer Identity session only when the account remains active, verified, has the same password hash and TOTP remains disabled under a row lock.';
COMMENT ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) IS
  'Issues a five-minute TOTP login challenge only if the active, verified account still has the exact password hash verified by the first factor and TOTP remains enabled.';
COMMENT ON FUNCTION trademate_private.complete_customer_identity_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) IS
  'Requires a current password-hash snapshot for the customer Identity challenge, then delegates TOTP replay protection, challenge consumption, session creation and audit/notification writes to the existing atomic completion function.';
COMMENT ON FUNCTION trademate_private.resolve_customer_identity(UUID) IS
  'Returns minimal identity and authentication-policy metadata to the dedicated customer Identity role; no password or MFA secret material is returned.';
COMMENT ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) IS
  'Resolves an active customer session by SHA-256 digest and returns only public identity fields and persisted session timestamps.';
 THEN
    RETURN NULL;
  END IF;

  PERFORM 1
  FROM public.users AS u
  JOIN public.user_credentials AS c ON c.user_id = u.id
  WHERE u.id = p_user_id
    AND u.status = 'active'
    AND u.email_verified_at IS NOT NULL
    AND c.password_hash = p_verified_password_hash
  FOR UPDATE OF u, c;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Lock an existing MFA policy row so a concurrent enrollment completion
  -- cannot turn MFA on between this check and password-only session issuance.
  SELECT s.totp_enabled INTO mfa_enabled
  FROM public.user_auth_security AS s
  WHERE s.user_id = p_user_id
  FOR UPDATE;

  IF FOUND AND mfa_enabled THEN
    RETURN NULL;
  END IF;

  RETURN trademate_private.issue_password_login_session(
    p_user_id, p_verified_password_hash, p_token_hash, p_expires_at, p_ip_address, p_user_agent
  );
END;
$function$;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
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

CREATE OR REPLACE FUNCTION trademate_private.complete_customer_identity_totp_login(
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
  challenge_user_id UUID;
  password_hash_snapshot TEXT;
  current_password_hash TEXT;
BEGIN
  IF p_challenge_hash IS NULL OR p_challenge_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;

  SELECT c.user_id, c.password_hash_snapshot
  INTO challenge_user_id, password_hash_snapshot
  FROM public.auth_login_challenges AS c
  WHERE c.token_hash = p_challenge_hash
    AND c.expires_at > pg_catalog.now()
    AND c.consumed_at IS NULL
    AND c.attempts < 5
  FOR UPDATE;

  IF NOT FOUND OR password_hash_snapshot IS NULL THEN
    RETURN;
  END IF;

  SELECT credentials.password_hash
  INTO current_password_hash
  FROM public.user_credentials AS credentials
  WHERE credentials.user_id = challenge_user_id
  FOR UPDATE;

  IF NOT FOUND OR current_password_hash IS DISTINCT FROM password_hash_snapshot THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT *
  FROM trademate_private.complete_totp_login(
    p_challenge_hash,
    p_matched_counter,
    p_session_token_hash,
    p_session_expires_at,
    p_ip_address,
    p_user_agent
  );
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
REVOKE ALL ON FUNCTION trademate_private.complete_customer_identity_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION trademate_private.resolve_customer_identity(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) FROM PUBLIC;

REVOKE ALL ON FUNCTION trademate_private.issue_customer_identity_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC;
DO $identity_old_grant_revoke$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION trademate_private.issue_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM trademate_identity';
  END IF;
END
$identity_old_grant_revoke$;

DO $identity_function_grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_password_login_credentials(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.issue_customer_identity_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_presented_session(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.logout_presented_session(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_totp_login_challenge(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.record_totp_login_failure(TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.complete_customer_identity_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity(UUID) TO trademate_identity';
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) TO trademate_identity';
  END IF;
END
$identity_function_grants$;

COMMENT ON FUNCTION trademate_private.issue_customer_identity_password_login_session(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) IS
  'Issues a password-only customer Identity session only when the account remains active, verified, has the same password hash and TOTP remains disabled under a row lock.';
COMMENT ON FUNCTION trademate_private.issue_customer_identity_totp_challenge(UUID, TEXT, TEXT) IS
  'Issues a five-minute TOTP login challenge only if the active, verified account still has the exact password hash verified by the first factor and TOTP remains enabled.';
COMMENT ON FUNCTION trademate_private.complete_customer_identity_totp_login(TEXT, BIGINT, TEXT, TIMESTAMPTZ, TEXT, TEXT) IS
  'Requires a current password-hash snapshot for the customer Identity challenge, then delegates TOTP replay protection, challenge consumption, session creation and audit/notification writes to the existing atomic completion function.';
COMMENT ON FUNCTION trademate_private.resolve_customer_identity(UUID) IS
  'Returns minimal identity and authentication-policy metadata to the dedicated customer Identity role; no password or MFA secret material is returned.';
COMMENT ON FUNCTION trademate_private.resolve_customer_identity_session(TEXT) IS
  'Resolves an active customer session by SHA-256 digest and returns only public identity fields and persisted session timestamps.';
