-- Customer-owned, cross-instance account-security rate limiting for Metadusk Identity.
-- Stores only a customer-keyed HMAC-SHA-256 subject digest; raw email, IP, token
-- and identity values must never be supplied to this function.
CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_rate_limits (
  action TEXT NOT NULL,
  subject_hash CHAR(64) NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT customer_identity_rate_limits_pk PRIMARY KEY (action, subject_hash),
  CONSTRAINT customer_identity_rate_limits_action_check CHECK (
    action IN (
      'authentication_login',
      'authentication_mfa',
      'password_reset_request',
      'password_reset_complete',
      'email_verification_request',
      'email_verification_complete',
      'identity_registration',
      'session_list',
      'session_revoke',
      'mfa_enrollment_begin',
      'mfa_enrollment_confirm',
      'mfa_disable_challenge',
      'mfa_disable',
      'mfa_login',
      'password_change',
      'organisation_session_list',
      'organisation_session_revoke',
      'session_revoke_all',
      'account_deletion_request',
      'account_deletion_cancel'
    )
  ),
  CONSTRAINT customer_identity_rate_limits_hash_check CHECK (subject_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT customer_identity_rate_limits_count_check CHECK (request_count > 0)
);

CREATE INDEX IF NOT EXISTS customer_identity_rate_limits_updated_at_idx
  ON trademate_private.customer_identity_rate_limits (updated_at);

CREATE OR REPLACE FUNCTION trademate_private.consume_customer_identity_rate_limit(
  p_action TEXT,
  p_subject_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  max_requests INTEGER;
  window_seconds INTEGER;
  v_now TIMESTAMPTZ := clock_timestamp();
  resulting_count INTEGER;
BEGIN
  IF p_subject_hash IS NULL OR p_subject_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid customer Identity rate-limit subject digest'
      USING ERRCODE = '22023';
  END IF;

  CASE p_action
    WHEN 'authentication_login' THEN max_requests := 5; window_seconds := 60;
    WHEN 'authentication_mfa' THEN max_requests := 5; window_seconds := 300;
    WHEN 'password_reset_request' THEN max_requests := 3; window_seconds := 900;
    WHEN 'password_reset_complete' THEN max_requests := 5; window_seconds := 900;
    WHEN 'email_verification_request' THEN max_requests := 3; window_seconds := 900;
    WHEN 'email_verification_complete' THEN max_requests := 5; window_seconds := 900;
    WHEN 'identity_registration' THEN max_requests := 3; window_seconds := 3600;
    WHEN 'session_list' THEN max_requests := 20; window_seconds := 60;
    WHEN 'session_revoke' THEN max_requests := 10; window_seconds := 60;
    WHEN 'mfa_enrollment_begin' THEN max_requests := 3; window_seconds := 900;
    WHEN 'mfa_enrollment_confirm' THEN max_requests := 5; window_seconds := 900;
    WHEN 'mfa_disable_challenge' THEN max_requests := 3; window_seconds := 900;
    WHEN 'mfa_disable' THEN max_requests := 5; window_seconds := 900;
    WHEN 'mfa_login' THEN max_requests := 5; window_seconds := 900;
    WHEN 'password_change' THEN max_requests := 5; window_seconds := 900;
    WHEN 'organisation_session_list' THEN max_requests := 20; window_seconds := 900;
    WHEN 'organisation_session_revoke' THEN max_requests := 10; window_seconds := 900;
    WHEN 'session_revoke_all' THEN max_requests := 3; window_seconds := 900;
    WHEN 'account_deletion_request' THEN max_requests := 2; window_seconds := 86400;
    WHEN 'account_deletion_cancel' THEN max_requests := 3; window_seconds := 900;
    ELSE
      RAISE EXCEPTION 'Unsupported customer Identity rate-limit action'
        USING ERRCODE = '22023';
  END CASE;

  INSERT INTO trademate_private.customer_identity_rate_limits AS limits
    (action, subject_hash, window_started_at, request_count, updated_at)
  VALUES
    (p_action, p_subject_hash, v_now, 1, v_now)
  ON CONFLICT (action, subject_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN limits.window_started_at <= v_now - make_interval(secs => window_seconds)
            THEN v_now
          ELSE limits.window_started_at
        END,
        request_count = CASE
          WHEN limits.window_started_at <= v_now - make_interval(secs => window_seconds)
            THEN 1
          ELSE limits.request_count + 1
        END,
        updated_at = v_now
  RETURNING request_count INTO resulting_count;

  -- Opportunistically bound retained history. Delete at most 100 expired
  -- counters per request so cleanup cannot turn authentication into an
  -- unbounded write workload under a large stale backlog.
  DELETE FROM trademate_private.customer_identity_rate_limits AS limits
   USING (
     SELECT ctid
       FROM trademate_private.customer_identity_rate_limits
      WHERE updated_at < v_now - INTERVAL '24 hours'
      ORDER BY updated_at
      LIMIT 100
   ) AS expired
   WHERE limits.ctid = expired.ctid;

  RETURN resulting_count <= max_requests;
END;
$function$;

REVOKE ALL ON TABLE trademate_private.customer_identity_rate_limits FROM PUBLIC;
DO $identity_rate_limit_table_revoke$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'REVOKE ALL ON TABLE trademate_private.customer_identity_rate_limits FROM trademate_identity';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE trademate_private.customer_identity_rate_limits FROM trademate_app';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_worker') THEN
    EXECUTE 'REVOKE ALL ON TABLE trademate_private.customer_identity_rate_limits FROM trademate_worker';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity_login') THEN
    EXECUTE 'REVOKE ALL ON TABLE trademate_private.customer_identity_rate_limits FROM trademate_identity_login';
  END IF;
END
$identity_rate_limit_table_revoke$;

REVOKE ALL ON FUNCTION trademate_private.consume_customer_identity_rate_limit(TEXT, TEXT) FROM PUBLIC;

DO $identity_rate_limit_grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION trademate_private.consume_customer_identity_rate_limit(TEXT, TEXT) TO trademate_identity';
  END IF;
END
$identity_rate_limit_grant$;

COMMENT ON TABLE trademate_private.customer_identity_rate_limits IS
  'Customer-owned atomic rate-limit counters for Metadusk Identity; stores only action names and customer-keyed HMAC-SHA-256 subject digests.';
COMMENT ON FUNCTION trademate_private.consume_customer_identity_rate_limit(TEXT, TEXT) IS
  'Atomically consumes a customer-owned fixed-window rate-limit allowance across all Identity instances; unknown actions and invalid digests fail closed.';
