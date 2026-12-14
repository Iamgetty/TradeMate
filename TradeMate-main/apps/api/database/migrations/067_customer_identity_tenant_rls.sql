-- Tenant isolation for the DII customer-owned metadata and OAuth state adapter.
-- Customer-controlled migration: never auto-applied by DII.
--
-- A database is bound to one configured DII tenant per runtime role. The
-- mapping is provisioned by the customer database owner after this migration.
-- The DII runtime role can read only its own mapping and cannot change it.

CREATE TABLE IF NOT EXISTS trademate_private.customer_identity_tenant_access (
  db_role NAME PRIMARY KEY,
  tenant_id TEXT NOT NULL UNIQUE
);

REVOKE ALL ON TABLE trademate_private.customer_identity_tenant_access FROM PUBLIC;
ALTER TABLE trademate_private.customer_identity_tenant_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_identity_tenant_access_self
  ON trademate_private.customer_identity_tenant_access;
CREATE POLICY customer_identity_tenant_access_self
  ON trademate_private.customer_identity_tenant_access
  FOR SELECT
  USING (db_role = current_user);

DO $identity_tenant_access_grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    EXECUTE 'GRANT SELECT ON TABLE trademate_private.customer_identity_tenant_access TO trademate_identity';
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE trademate_private.customer_identity_tenant_access FROM trademate_identity';
  END IF;
END
$identity_tenant_access_grant$;

DO $identity_metadata_rls$
DECLARE
  table_name TEXT;
  required_tables TEXT[] := ARRAY[
    'customer_identity_metadata',
    'customer_identity_oauth_consents',
    'customer_identity_oauth_pending',
    'customer_identity_oauth_codes',
    'customer_identity_oauth_issued',
    'customer_identity_oauth_revoked'
  ];
BEGIN
  FOREACH table_name IN ARRAY required_tables LOOP
    IF pg_catalog.to_regclass('trademate_private.' || table_name) IS NULL THEN
      RAISE EXCEPTION 'Required DII customer metadata table trademate_private.% is missing; apply migration 065 before migration 067.', table_name;
    END IF;

    EXECUTE pg_catalog.format(
      'ALTER TABLE trademate_private.%I ENABLE ROW LEVEL SECURITY',
      table_name
    );
    EXECUTE pg_catalog.format(
      'DROP POLICY IF EXISTS customer_identity_tenant_isolation ON trademate_private.%I',
      table_name
    );
    EXECUTE pg_catalog.format(
      'CREATE POLICY customer_identity_tenant_isolation ON trademate_private.%I FOR ALL TO trademate_identity USING (tenant_id = (SELECT access.tenant_id FROM trademate_private.customer_identity_tenant_access AS access WHERE access.db_role = current_user)) WITH CHECK (tenant_id = (SELECT access.tenant_id FROM trademate_private.customer_identity_tenant_access AS access WHERE access.db_role = current_user))',
      table_name
    );
  END LOOP;
END
$identity_metadata_rls$;

COMMENT ON TABLE trademate_private.customer_identity_tenant_access IS
  'Customer-administered mapping of the dedicated DII runtime role to its one permitted tenant. DII runtime can read its own row but cannot mutate the mapping.';
