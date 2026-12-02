const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const { Pool } = require('pg');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
  const subjectHash = createHash('sha256').update(randomBytes(32)).digest('hex');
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
    await assert.rejects(
      pool.query(
        'SELECT trademate_private.consume_customer_identity_rate_limit($1, $2)',
        ['authentication_login', 'not-a-sha256-digest'],
      ),
      /Invalid customer Identity rate-limit subject digest/,
    );
    process.stdout.write('Customer Identity distributed rate-limit concurrency and fail-closed tests passed.\\n');
  } finally {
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
