const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { Pool } = require('pg');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
  const tenant = 'mdi-conformance-' + randomUUID();
  const identity = 'mdi_ext_' + randomUUID();
  const client = 'mdi_app_' + randomBytes(16).toString('hex');
  const pendingHash = randomBytes(32).toString('hex');
  const codeHash = randomBytes(32).toString('hex');
  const challenge = randomBytes(32).toString('base64url');
  const jti = 'mdi-conformance-' + randomUUID();
  const expiry = Math.floor(Date.now() / 1000) + 180;
  const redirectUri = 'https://client.example.test/callback';
  const pendingPayload = { identityId: identity, clientId: client, state: 'synthetic-state', nonce: 'synthetic-nonce', redirectUri, codeChallenge: challenge, codeChallengeMethod: 'S256' };
  const codePayload = { identityId: identity, clientId: client, redirectUri, codeChallenge: challenge, nonce: 'synthetic-nonce', scopes: ['openid'], expiresAt: expiry };
  try {
    const tables = await pool.query(`
      SELECT
        to_regclass('trademate_private.customer_identity_metadata') IS NOT NULL AS metadata,
        to_regclass('trademate_private.customer_identity_oauth_consents') IS NOT NULL AS consents,
        to_regclass('trademate_private.customer_identity_oauth_pending') IS NOT NULL AS pending,
        to_regclass('trademate_private.customer_identity_oauth_codes') IS NOT NULL AS codes,
        to_regclass('trademate_private.customer_identity_oauth_issued') IS NOT NULL AS issued,
        to_regclass('trademate_private.customer_identity_oauth_revoked') IS NOT NULL AS revoked
    `);
    assert.deepEqual(Object.values(tables.rows[0]), [true, true, true, true, true, true], 'migration 065 must create all customer metadata/OAuth tables');

    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_pending (tenant_id,state_hash,identity_id,expires_at,payload) VALUES ($1,$2,$3,$4,$5::jsonb)',
      [tenant, pendingHash, identity, expiry, JSON.stringify(pendingPayload)],
    );
    const wrongIdentity = await pool.query(
      'DELETE FROM trademate_private.customer_identity_oauth_pending WHERE tenant_id=$1 AND state_hash=$2 AND identity_id=$3 AND expires_at>$4 RETURNING payload',
      [tenant, pendingHash, identity + '-wrong', Math.floor(Date.now() / 1000)],
    );
    assert.equal(wrongIdentity.rowCount, 0, 'pending consent must be identity-bound');
    const pendingResults = await Promise.all(Array.from({ length: 2 }, () => pool.query(
      'DELETE FROM trademate_private.customer_identity_oauth_pending WHERE tenant_id=$1 AND state_hash=$2 AND identity_id=$3 AND expires_at>$4 RETURNING payload',
      [tenant, pendingHash, identity, Math.floor(Date.now() / 1000)],
    )));
    assert.equal(pendingResults.reduce((n, result) => n + result.rowCount, 0), 1, 'pending consent must be consumed exactly once');

    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_codes (tenant_id,code_hash,identity_id,client_id,redirect_uri,expires_at,payload) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)',
      [tenant, codeHash, identity, client, redirectUri, expiry, JSON.stringify(codePayload)],
    );
    const lookup = await pool.query(
      "SELECT payload->>'codeChallenge' AS challenge FROM trademate_private.customer_identity_oauth_codes WHERE tenant_id=$1 AND code_hash=$2 AND client_id=$3 AND redirect_uri=$4 AND expires_at>$5",
      [tenant, codeHash, client, redirectUri, Math.floor(Date.now() / 1000)],
    );
    assert.equal(lookup.rows[0].challenge, challenge, 'PKCE challenge must be retrievable before redemption');
    const wrongBinding = await pool.query(
      'DELETE FROM trademate_private.customer_identity_oauth_codes WHERE tenant_id=$1 AND code_hash=$2 AND client_id=$3 AND redirect_uri=$4 AND expires_at>$5 AND payload->>\'codeChallenge\'=$6 RETURNING payload',
      [tenant, codeHash, client + '-wrong', redirectUri, Math.floor(Date.now() / 1000), challenge],
    );
    assert.equal(wrongBinding.rowCount, 0, 'wrong client cannot consume an authorization code');
    const codeResults = await Promise.all(Array.from({ length: 2 }, () => pool.query(
      'DELETE FROM trademate_private.customer_identity_oauth_codes WHERE tenant_id=$1 AND code_hash=$2 AND client_id=$3 AND redirect_uri=$4 AND expires_at>$5 AND payload->>\'codeChallenge\'=$6 RETURNING payload',
      [tenant, codeHash, client, redirectUri, Math.floor(Date.now() / 1000), challenge],
    )));
    assert.equal(codeResults.reduce((n, result) => n + result.rowCount, 0), 1, 'authorization code must be redeemed exactly once');

    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_consents (tenant_id,identity_id,client_id,scopes) VALUES ($1,$2,$3,$4::jsonb)',
      [tenant, identity, client, JSON.stringify(['openid', 'profile'])],
    );
    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_issued (tenant_id,jti,identity_id,client_id,expires_at) VALUES ($1,$2,$3,$4,$5)',
      [tenant, jti, identity, client, expiry],
    );
    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_pending (tenant_id,state_hash,identity_id,expires_at,payload) VALUES ($1,$2,$3,$4,$5::jsonb)',
      [tenant, randomBytes(32).toString('hex'), identity, expiry, JSON.stringify({ identityId: identity, clientId: client })],
    );
    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_codes (tenant_id,code_hash,identity_id,client_id,redirect_uri,expires_at,payload) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)',
      [tenant, randomBytes(32).toString('hex'), identity, client, redirectUri, expiry, JSON.stringify(codePayload)],
    );
    const foreign = await pool.query(
      'SELECT scopes FROM trademate_private.customer_identity_oauth_consents WHERE tenant_id=$1 AND identity_id=$2 AND client_id=$3',
      [tenant + '-foreign', identity, client],
    );
    assert.equal(foreign.rowCount, 0, 'OAuth consent must be tenant-isolated');

    const tx = await pool.connect();
    try {
      await tx.query('BEGIN');
      await tx.query('SELECT 1 FROM trademate_private.customer_identity_oauth_consents WHERE tenant_id=$1 AND identity_id=$2 AND client_id=$3 FOR UPDATE', [tenant, identity, client]);
      await tx.query('DELETE FROM trademate_private.customer_identity_oauth_consents WHERE tenant_id=$1 AND identity_id=$2 AND client_id=$3', [tenant, identity, client]);
      await tx.query(`INSERT INTO trademate_private.customer_identity_oauth_revoked (tenant_id,jti,client_id,token_type,expires_at)
        SELECT tenant_id,jti,client_id,'oidc_access',expires_at FROM trademate_private.customer_identity_oauth_issued
        WHERE tenant_id=$1 AND identity_id=$2 AND client_id=$3 AND expires_at>$4
        ON CONFLICT (tenant_id,jti) DO UPDATE SET expires_at=GREATEST(customer_identity_oauth_revoked.expires_at,EXCLUDED.expires_at)`,
      [tenant, identity, client, Math.floor(Date.now() / 1000)]);
      await tx.query('DELETE FROM trademate_private.customer_identity_oauth_pending WHERE tenant_id=$1 AND identity_id=$2 AND payload->>\'clientId\'=$3', [tenant, identity, client]);
      await tx.query('DELETE FROM trademate_private.customer_identity_oauth_codes WHERE tenant_id=$1 AND identity_id=$2 AND client_id=$3', [tenant, identity, client]);
      await tx.query('COMMIT');
    } catch (error) {
      await tx.query('ROLLBACK');
      throw error;
    } finally { tx.release(); }
    const cascade = await pool.query(`
      SELECT
        EXISTS (SELECT 1 FROM trademate_private.customer_identity_oauth_consents WHERE tenant_id=$1 AND identity_id=$2 AND client_id=$3) AS consent_exists,
        EXISTS (SELECT 1 FROM trademate_private.customer_identity_oauth_pending WHERE tenant_id=$1 AND identity_id=$2 AND payload->>'clientId'=$3) AS pending_exists,
        EXISTS (SELECT 1 FROM trademate_private.customer_identity_oauth_codes WHERE tenant_id=$1 AND identity_id=$2 AND client_id=$3) AS code_exists,
        EXISTS (SELECT 1 FROM trademate_private.customer_identity_oauth_revoked WHERE tenant_id=$1 AND jti=$4 AND expires_at>$5) AS token_revoked
    `, [tenant, identity, client, jti, Math.floor(Date.now() / 1000)]);
    assert.deepEqual(Object.values(cascade.rows[0]), [false, false, false, true], 'consent revocation must cascade to pending/code removal and issued-token revocation');

    const expiredPendingHash = randomBytes(32).toString('hex');
    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_pending (tenant_id,state_hash,identity_id,expires_at,payload) VALUES ($1,$2,$3,$4,$5::jsonb)',
      [tenant, expiredPendingHash, identity, Math.floor(Date.now() / 1000) - 1, JSON.stringify(pendingPayload)],
    );
    const expiredPending = await pool.query(
      'DELETE FROM trademate_private.customer_identity_oauth_pending WHERE tenant_id=$1 AND state_hash=$2 AND identity_id=$3 AND expires_at>$4 RETURNING payload',
      [tenant, expiredPendingHash, identity, Math.floor(Date.now() / 1000)],
    );
    assert.equal(expiredPending.rowCount, 0, 'expired pending consent must not be consumed');

    const expiredCodeHash = randomBytes(32).toString('hex');
    await pool.query(
      'INSERT INTO trademate_private.customer_identity_oauth_codes (tenant_id,code_hash,identity_id,client_id,redirect_uri,expires_at,payload) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)',
      [tenant, expiredCodeHash, identity, client, redirectUri, Math.floor(Date.now() / 1000) - 1, JSON.stringify({ ...codePayload, expiresAt: Math.floor(Date.now() / 1000) - 1 })],
    );
    const expiredCode = await pool.query(
      'DELETE FROM trademate_private.customer_identity_oauth_codes WHERE tenant_id=$1 AND code_hash=$2 AND client_id=$3 AND redirect_uri=$4 AND expires_at>$5 RETURNING payload',
      [tenant, expiredCodeHash, client, redirectUri, Math.floor(Date.now() / 1000)],
    );
    assert.equal(expiredCode.rowCount, 0, 'expired authorization code must not be redeemed');

    const metadataId = 'mdi_app_' + randomBytes(16).toString('hex');
    const metadataPayload = { id: metadataId, clientId: metadataId, ownerIdentityId: identity, name: 'Synthetic metadata client', status: 'active' };
    await pool.query(
      "INSERT INTO trademate_private.customer_identity_metadata (tenant_id,record_type,record_id,owner_id,status,payload,secret_hash) VALUES ($1,'application',$2,$3,'active',$4::jsonb,$5)",
      [tenant, metadataId, identity, JSON.stringify(metadataPayload), randomBytes(32).toString('hex')],
    );
    const isolatedMetadata = await pool.query(
      "SELECT 1 FROM trademate_private.customer_identity_metadata WHERE tenant_id=$1 AND record_type='application' AND record_id=$2",
      [tenant + '-foreign', metadataId],
    );
    assert.equal(isolatedMetadata.rowCount, 0, 'application metadata must be tenant-isolated');

    const audience = 'https://resource-' + randomUUID() + '.example.test/';
    const resourceId = 'mdi_res_' + randomBytes(16).toString('hex');
    await pool.query(
      "INSERT INTO trademate_private.customer_identity_metadata (tenant_id,record_type,record_id,owner_id,lookup_value,status,payload) VALUES ($1,'federation',$2,$3,$4,'active',$5::jsonb)",
      [tenant, resourceId, identity, audience, JSON.stringify({ id: resourceId, ownerIdentityId: identity, audience, status: 'active' })],
    );
    const duplicateAudience = await pool.query(
      "INSERT INTO trademate_private.customer_identity_metadata (tenant_id,record_type,record_id,owner_id,lookup_value,status,payload) VALUES ($1,'federation',$2,$3,$4,'active',$5::jsonb) ON CONFLICT DO NOTHING RETURNING record_id",
      [tenant, 'mdi_res_' + randomBytes(16).toString('hex'), identity, audience, JSON.stringify({ audience })],
    );
    assert.equal(duplicateAudience.rowCount, 0, 'active federation audiences must be unique within a tenant');

    process.stdout.write('Customer Identity metadata/OAuth schema, PKCE, atomic consumption, tenant isolation and revocation tests passed.\\n');
  } finally {
    await pool.query('DELETE FROM trademate_private.customer_identity_metadata WHERE tenant_id=$1', [tenant]).catch(() => undefined);
    for (const table of ['customer_identity_oauth_consents','customer_identity_oauth_pending','customer_identity_oauth_codes','customer_identity_oauth_issued','customer_identity_oauth_revoked']) {
      await pool.query('DELETE FROM trademate_private.' + table + ' WHERE tenant_id=$1', [tenant]).catch(() => undefined);
    }
    await pool.end();
  }
}

main().catch(error => {
  process.stderr.write('Customer Identity metadata/OAuth integration test failed: ' + error.message + '\\n');
  process.exitCode = 1;
});
