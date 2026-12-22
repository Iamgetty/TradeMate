-- Tenant isolation for the DII customer-owned metadata and OAuth state adapter.
-- Customer-controlled migration: never auto-applied by DII.
--
-- A database is bound to one configured DII tenant per runtime role. The
-- mapping is provisioned by the customer database owner after this migration.
-- The DII runtime role can read only its own mapping and cannot change it.

DO $identity_role_check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'trademate_identity') THEN
    RAISE EXCEPTION 'The dedicated trademate_identity role must exist before applying DII tenant RLS.';
  END IF;
END
$identity_role_check$;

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
  FOR SELECT TO trademate_identity
  USING (db_role = current_user);

GRANT SELECT ON TABLE trademate_private.customer_identity_tenant_access TO trademate_identity;
GRANT SELECT ON TABLE public.schema_migrations TO trademate_identity;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.schema_migrations FROM trademate_identity;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE trademate_private.customer_identity_tenant_access FROM trademate_identity;

DO $identity_metadata_rls$
DECLARE
  table_name TEXT;
  relation_oid REGCLASS;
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
    relation_oid := pg_catalog.to_regclass('trademate_private.' || table_name);
    IF relation_oid IS NULL THEN
      RAISE EXCEPTION 'Required DII customer metadata table trademate_private.% is missing; apply migration 065 before migration 067.', table_name;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute
      WHERE attrelid = relation_oid AND attname = 'tenant_id'
        AND attnum > 0 AND NOT attisdropped
    ) THEN
      RAISE EXCEPTION 'Required tenant_id column is missing from trademate_private.%.', table_name;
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
