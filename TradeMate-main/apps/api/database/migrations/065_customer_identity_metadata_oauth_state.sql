-- Customer-owned durable metadata and OAuth/OIDC state for Metadusk Identity.
-- Apply only to an isolated TradeMate sandbox after review; never auto-run.
CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_metadata (
  tenant_id TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('application','organisation','membership','service_identity','federation')),
  record_id TEXT NOT NULL,
  owner_id TEXT,
  lookup_value TEXT,
  status TEXT NOT NULL,
  payload JSONB NOT NULL,
  secret_hash CHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, record_type, record_id),
  CHECK (secret_hash IS NULL OR secret_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS customer_identity_metadata_owner_idx
  ON trademate_private.customer_identity_metadata (tenant_id, record_type, owner_id);
CREATE INDEX IF NOT EXISTS customer_identity_metadata_lookup_idx
  ON trademate_private.customer_identity_metadata (tenant_id, record_type, lookup_value);
CREATE UNIQUE INDEX IF NOT EXISTS customer_identity_metadata_active_audience_uq
  ON trademate_private.customer_identity_metadata (tenant_id, lookup_value)
  WHERE record_type = 'federation' AND status = 'active';

CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_oauth_consents (
  tenant_id TEXT NOT NULL,
  identity_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, identity_id, client_id),
  CHECK (jsonb_typeof(scopes) = 'array')
);
CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_oauth_pending (
  tenant_id TEXT NOT NULL,
  state_hash CHAR(64) NOT NULL,
  identity_id TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, state_hash),
  CHECK (state_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS customer_identity_oauth_pending_expiry_idx
  ON trademate_private.customer_identity_oauth_pending (expires_at);
CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_oauth_codes (
  tenant_id TEXT NOT NULL,
  code_hash CHAR(64) NOT NULL,
  identity_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, code_hash),
  CHECK (code_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX IF NOT EXISTS customer_identity_oauth_codes_expiry_idx
  ON trademate_private.customer_identity_oauth_codes (expires_at);
CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_oauth_issued (
  tenant_id TEXT NOT NULL,
  jti TEXT NOT NULL,
  identity_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, jti)
);
CREATE INDEX IF NOT EXISTS customer_identity_oauth_issued_consent_idx
  ON trademate_private.customer_identity_oauth_issued (tenant_id, identity_id, client_id);
CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_oauth_revoked (
  tenant_id TEXT NOT NULL,
  jti TEXT NOT NULL,
  client_id TEXT NOT NULL,
  token_type TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, jti)
);
CREATE INDEX IF NOT EXISTS customer_identity_oauth_revoked_expiry_idx
  ON trademate_private.customer_identity_oauth_revoked (expires_at);

-- Identity's dedicated login principal may access metadata and OAuth records,
-- but never the rate-limit counter table directly.
DO $identity_metadata_grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE trademate_private.customer_identity_metadata TO trademate_identity';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE trademate_private.customer_identity_oauth_consents TO trademate_identity';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE trademate_private.customer_identity_oauth_pending TO trademate_identity';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE trademate_private.customer_identity_oauth_codes TO trademate_identity';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE trademate_private.customer_identity_oauth_issued TO trademate_identity';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE trademate_private.customer_identity_oauth_revoked TO trademate_identity';
  END IF;
END
$identity_metadata_grants$;

COMMENT ON TABLE trademate_private.customer_identity_metadata IS
  'Tenant-scoped customer-owned application, organisation, service identity and federation metadata for Metadusk Identity.';
COMMENT ON TABLE trademate_private.customer_identity_oauth_codes IS
  'Hashed, short-lived, single-use OAuth/OIDC authorization codes with client, redirect and PKCE binding.';
