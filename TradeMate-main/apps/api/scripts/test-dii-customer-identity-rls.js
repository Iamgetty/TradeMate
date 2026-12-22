'use strict';

const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { Pool } = require('pg');

function resolveTestConnectionString(env = process.env) {
  const value = env.DII_CUSTOMER_RLS_TEST_DATABASE_URL;
  if (!value) throw new Error('DII_CUSTOMER_RLS_TEST_DATABASE_URL is required; no generic DATABASE_URL fallback is allowed.');
  let url;
  try { url = new URL(value); } catch { throw new Error('DII_CUSTOMER_RLS_TEST_DATABASE_URL must be a valid PostgreSQL URL.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('A PostgreSQL URL is required.');
  if (url.search || url.hash) throw new Error('The DII customer RLS test URL must not contain query parameters or a fragment.');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) throw new Error('The DII customer RLS test is restricted to loopback PostgreSQL.');
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!/(^|[_-])(test|testing|ci)([_-]|$)/i.test(database)) throw new Error('The database name must explicitly identify a test/CI database.');
  return value;
}

async function main() {
  const connectionString = resolveTestConnectionString();
  const admin = new Pool({ connectionString, max: 1 });
  const suffix = randomUUID().replace(/-/g, '');
  const loginRole = 'dii_identity_rls_test_' + randomBytes(4).toString('hex');
  const password = randomBytes(32).toString('hex');
  const tenantA = 'dii-rls-a-' + suffix;
  const tenantB = 'dii-rls-b-' + suffix;
  const recordIds = Array.from({ length: 6 }, () => randomUUID());
  const now = Math.floor(Date.now() / 1000);
  let runtime;
  let previousTenant = null;
  let mappingExisted = false;
  const tables = [
    'customer_identity_metadata',
    'customer_identity_oauth_consents',
    'customer_identity_oauth_pending',
    'customer_identity_oauth_codes',
    'customer_identity_oauth_issued',
    'customer_identity_oauth_revoked',
  ];

  try {
    const role = await admin.query(
      "SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_catalog.pg_roles WHERE rolname='trademate_identity'",
    );
    assert.equal(role.rowCount, 1, 'migration 063 must provision the dedicated DII role');
    assert.deepEqual(role.rows[0], {
      rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false,
    });
    const migrationChecksum = await admin.query(
      "SELECT checksum FROM public.schema_migrations WHERE migration_name='067_customer_identity_tenant_rls.sql'",
    );
    assert.equal(migrationChecksum.rowCount, 1, 'migration 067 must be recorded');
    assert.equal(
      migrationChecksum.rows[0].checksum,
      '6eb2ba8ecfd1f3fd41ad23f28c1b33b09c8a8402c805814efe5a9b3dcf0e6528',
      'migration 067 must match the reviewed SHA-256 checksum',
    );

    const existingMapping = await admin.query(
      'SELECT tenant_id FROM trademate_private.customer_identity_tenant_access WHERE db_role=$1',
      ['trademate_identity'],
    );
    mappingExisted = existingMapping.rowCount === 1;
    previousTenant = existingMapping.rows[0]?.tenant_id ?? null;
    await admin.query(
      "INSERT INTO trademate_private.customer_identity_tenant_access(db_role,tenant_id) VALUES ('trademate_identity',$1) ON CONFLICT (db_role) DO UPDATE SET tenant_id=EXCLUDED.tenant_id",
      [tenantA],
    );

    for (let i = 0; i < tables.length; i += 1) {
      const id = recordIds[i];
      if (tables[i] === 'customer_identity_metadata') {
        for (const tenant of [tenantA, tenantB]) await admin.query(
          "INSERT INTO trademate_private.customer_identity_metadata(tenant_id,record_type,record_id,status,payload) VALUES ($1,'application',$2,'active','{}'::jsonb)",
          [tenant, id],
        );
      } else if (tables[i] === 'customer_identity_oauth_consents') {
        for (const tenant of [tenantA, tenantB]) await admin.query(
          "INSERT INTO trademate_private.customer_identity_oauth_consents(tenant_id,identity_id,client_id,scopes) VALUES ($1,$2,$3,'[\"openid\"]'::jsonb)",
          [tenant, 'identity-' + id, 'client-' + id],
        );
      } else if (tables[i] === 'customer_identity_oauth_pending') {
        for (const tenant of [tenantA, tenantB]) await admin.query(
          "INSERT INTO trademate_private.customer_identity_oauth_pending(tenant_id,state_hash,identity_id,expires_at,payload) VALUES ($1,$2,$3,$4,'{}'::jsonb)",
          [tenant, randomBytes(32).toString('hex'), 'identity-' + id, now + 300],
        );
      } else if (tables[i] === 'customer_identity_oauth_codes') {
        for (const tenant of [tenantA, tenantB]) await admin.query(
          "INSERT INTO trademate_private.customer_identity_oauth_codes(tenant_id,code_hash,identity_id,client_id,redirect_uri,expires_at,payload) VALUES ($1,$2,$3,$4,'https://client.example.invalid/callback',$5,'{}'::jsonb)",
          [tenant, randomBytes(32).toString('hex'), 'identity-' + id, 'client-' + id, now + 300],
        );
      } else if (tables[i] === 'customer_identity_oauth_issued') {
        for (const tenant of [tenantA, tenantB]) await admin.query(
          "INSERT INTO trademate_private.customer_identity_oauth_issued(tenant_id,jti,identity_id,client_id,expires_at) VALUES ($1,$2,$3,$4,$5)",
          [tenant, 'jti-' + id, 'identity-' + id, 'client-' + id, now + 300],
        );
      } else {
        for (const tenant of [tenantA, tenantB]) await admin.query(
          "INSERT INTO trademate_private.customer_identity_oauth_revoked(tenant_id,jti,client_id,token_type,expires_at) VALUES ($1,$2,$3,'access',$4)",
          [tenant, 'revoked-' + id, 'client-' + id, now + 300],
        );
      }
    }

    await admin.query(
      'CREATE ROLE ' + loginRole + " LOGIN PASSWORD '" + password + "' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE",
    );
    await admin.query('GRANT trademate_identity TO ' + loginRole);
    const runtimeUrl = new URL(connectionString);
    runtimeUrl.username = loginRole;
    runtimeUrl.password = password;
    runtime = new Pool({ connectionString: runtimeUrl.toString(), max: 1 });
    const client = await runtime.connect();
    try {
      await client.query('SET ROLE trademate_identity');
      const identity = await client.query('SELECT current_user, session_user');
      assert.equal(identity.rows[0].current_user, 'trademate_identity');
      assert.equal(identity.rows[0].session_user, loginRole);

      const rlsState = await client.query(
        "SELECT count(*)::int AS total, count(*) FILTER (WHERE rel.relrowsecurity)::int AS enabled FROM pg_catalog.pg_class rel JOIN pg_catalog.pg_namespace ns ON ns.oid=rel.relnamespace WHERE ns.nspname='trademate_private' AND rel.relname=ANY($1::text[])",
        [tables],
      );
      assert.equal(rlsState.rows[0].total, tables.length);
      assert.equal(rlsState.rows[0].enabled, tables.length, 'all DII metadata/OAuth tables must enforce RLS');

      const mapping = await client.query(
        'SELECT tenant_id FROM trademate_private.customer_identity_tenant_access WHERE db_role=current_user',
      );
      assert.deepEqual(mapping.rows.map(row => row.tenant_id), [tenantA]);
      assert.equal((await client.query('SELECT * FROM trademate_private.customer_identity_tenant_access')).rowCount, 1);
      await assert.rejects(
        client.query("UPDATE trademate_private.customer_identity_tenant_access SET tenant_id='forged' WHERE db_role=current_user"),
        /permission denied/i,
      );

      for (const table of tables) {
        const visible = await client.query('SELECT tenant_id FROM trademate_private.' + table);
        assert.deepEqual(visible.rows.map(row => row.tenant_id), [tenantA], table + ' must expose only the mapped tenant');
      }

      await assert.rejects(
        client.query(
          "INSERT INTO trademate_private.customer_identity_metadata(tenant_id,record_type,record_id,status,payload) VALUES ($1,'application',$2,'active','{}'::jsonb)",
          [tenantB, randomUUID()],
        ),
        /row-level security policy/i,
      );
      const crossTenantUpdate = await client.query(
        "UPDATE trademate_private.customer_identity_metadata SET status='revoked' WHERE tenant_id=$1",
        [tenantB],
      );
      assert.equal(crossTenantUpdate.rowCount, 0);
      const crossTenantDelete = await client.query(
        'DELETE FROM trademate_private.customer_identity_metadata WHERE tenant_id=$1',
        [tenantB],
      );
      assert.equal(crossTenantDelete.rowCount, 0);

      await admin.query(
        'UPDATE trademate_private.customer_identity_tenant_access SET tenant_id=$1 WHERE db_role=$2',
        [tenantB, 'trademate_identity'],
      );
      const switched = await client.query('SELECT tenant_id FROM trademate_private.customer_identity_metadata');
      assert.deepEqual(switched.rows.map(row => row.tenant_id), [tenantB],
        'changing the customer-owned role mapping must change the only visible tenant');
    } finally {
      client.release();
    }

    process.stdout.write('DII customer metadata RLS qualification passed on an isolated loopback PostgreSQL database.\n');
  } finally {
    if (runtime) await runtime.end().catch(() => {});
    for (const table of tables) {
      await admin.query('DELETE FROM trademate_private.' + table + ' WHERE tenant_id = ANY($1::text[])', [[tenantA, tenantB]]).catch(() => {});
    }
    if (mappingExisted) {
      await admin.query(
        'UPDATE trademate_private.customer_identity_tenant_access SET tenant_id=$1 WHERE db_role=$2',
        [previousTenant, 'trademate_identity'],
      ).catch(() => {});
    } else {
      await admin.query(
        'DELETE FROM trademate_private.customer_identity_tenant_access WHERE db_role=$1',
        ['trademate_identity'],
      ).catch(() => {});
    }
    await admin.query('REVOKE trademate_identity FROM ' + loginRole).catch(() => {});
    await admin.query('DROP ROLE IF EXISTS ' + loginRole).catch(() => {});
    await admin.end();
  }
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write('DII customer metadata RLS qualification failed: ' + (error?.message || 'unknown error') + '\n');
    process.exitCode = 1;
  });
}

module.exports = { resolveTestConnectionString };
