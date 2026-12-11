const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const { Pool } = require('pg');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
  const subjectHash = createHash('sha256').update(randomBytes(32)).digest('hex');
  let staleHashes = [];
  const actionHashes = [];
  try {
    const privileges = await pool.query(`
      SELECT
        has_table_privilege('trademate_identity', 'trademate_private.customer_identity_rate_limits', 'SELECT') AS can_read,
        has_table_privilege('trademate_identity', 'trademate_private.customer_identity_rate_limits', 'INSERT') AS can_insert,
        has_function_privilege('trademate_identity', 'trademate_private.consume_customer_identity_rate_limit(text,text)', 'EXECUTE') AS can_consume
    `);
    assert.equal(privileges.rows[0].can_read, false, 'Identity role must not read rate-limit counters directly');
    assert.equal(privileges.rows[0].can_insert, false, 'Identity role must not write rate-limit counters directly');
    assert.equal(privileges.rows[0].can_consume, true, 'Identity role must execute the narrow rate-limit function');
    const attempts = await Promise.all(Array.from({ length: 8 }, () =>
      pool.query(
        'SELECT trademate_private.consume_customer_identity_rate_limit($1, $2) AS allowed',
        ['authentication_login', subjectHash],
      ),
    ));
    const allowed = attempts.filter(result => result.rows[0].allowed === true).length;
    assert.equal(allowed, 5, 'concurrent login attempts must atomically consume exactly five allowances');
    const blocked = await pool.query(
      'SELECT trademate_private.consume_customer_identity_rate_limit($1, $2) AS allowed',
      ['authentication_login', subjectHash],
    );
    assert.equal(blocked.rows[0].allowed, false, 'the next login attempt must be denied');
    const separateAction = await pool.query(
      'SELECT trademate_private.consume_customer_identity_rate_limit($1, $2) AS allowed',
      ['password_reset_request', subjectHash],
    );
    assert.equal(separateAction.rows[0].allowed, true, 'rate-limit buckets must be isolated by action');
    const supportedActions = [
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
      'account_deletion_cancel',
    ];
    for (const action of supportedActions) {
      const actionHash = createHash('sha256').update(randomBytes(32)).digest('hex');
      actionHashes.push(actionHash);
      const result = await pool.query(
        'SELECT trademate_private.consume_customer_identity_rate_limit($1, $2) AS allowed',
        [action, actionHash],
      );
      assert.equal(result.rows[0].allowed, true, action + ' must be supported by the customer policy');
    }
    await assert.rejects(
      pool.query(
        'SELECT trademate_private.consume_customer_identity_rate_limit($1, $2)',
        ['authentication_login', 'not-a-sha256-digest'],
      ),
      /Invalid customer Identity rate-limit subject digest/,
    );
    staleHashes = Array.from({ length: 125 }, () =>
      createHash('sha256').update(randomBytes(32)).digest('hex'),
    );
    await pool.query(
      `INSERT INTO trademate_private.customer_identity_rate_limits
         (action, subject_hash, window_started_at, request_count, updated_at)
       SELECT 'authentication_login', subject_hash, now() - INTERVAL '25 hours', 1, now() - INTERVAL '25 hours'
         FROM unnest($1::text[]) AS seeded(subject_hash)`,
      [staleHashes],
    );
    await pool.query(
      'SELECT trademate_private.consume_customer_identity_rate_limit($1, $2)',
      ['authentication_login', subjectHash],
    );
    const remainingStale = await pool.query(
      'SELECT count(*)::integer AS count FROM trademate_private.customer_identity_rate_limits WHERE subject_hash = ANY($1::text[])',
      [staleHashes],
    );
    assert.equal(remainingStale.rows[0].count, 25, 'one request must delete no more than 100 stale counters');
    await pool.query(
      'DELETE FROM trademate_private.customer_identity_rate_limits WHERE subject_hash = ANY($1::text[])',
      [staleHashes],
    );
    process.stdout.write('Customer Identity distributed rate-limit concurrency, fail-closed and bounded-cleanup tests passed.\\n');
  } finally {
    await pool.query(
      'DELETE FROM trademate_private.customer_identity_rate_limits WHERE subject_hash = ANY($1::text[])',
      [staleHashes],
    ).catch(() => undefined);
    await pool.query(
      'DELETE FROM trademate_private.customer_identity_rate_limits WHERE subject_hash = ANY($1::text[])',
      [actionHashes],
    ).catch(() => undefined);
    await pool.query(
      'DELETE FROM trademate_private.customer_identity_rate_limits WHERE subject_hash = $1',
      [subjectHash],
    ).catch(() => undefined);
    await pool.end();
  }
}

main().catch(error => {
  process.stderr.write('Customer Identity rate-limit integration test failed: ' + error.message + '\\n');
  process.exitCode = 1;
});
