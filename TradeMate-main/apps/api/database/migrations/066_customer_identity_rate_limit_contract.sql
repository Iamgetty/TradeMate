-- Additive upgrade for the customer-owned DII rate limiter.
-- Migration 064 may already be applied; preserve it and extend its allowlist/function here.
-- The application sends only customer-keyed HMAC-SHA-256 digests, never raw identifiers.
ALTER TABLE trademate_private.customer_identity_rate_limits
  DROP CONSTRAINT IF EXISTS customer_identity_rate_limits_action_check;

ALTER TABLE trademate_private.customer_identity_rate_limits
  ADD CONSTRAINT customer_identity_rate_limits_action_check CHECK (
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
  );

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

COMMENT ON TABLE trademate_private.customer_identity_rate_limits IS
  'Customer-owned atomic rate-limit counters for Metadusk Identity; stores only action names and customer-keyed HMAC-SHA-256 subject digests.';
COMMENT ON FUNCTION trademate_private.consume_customer_identity_rate_limit(TEXT, TEXT) IS
  'Atomically consumes a customer-owned fixed-window rate-limit allowance across all Identity instances; accepts only customer-keyed HMAC-SHA-256 digests and fails closed for unknown actions.';
