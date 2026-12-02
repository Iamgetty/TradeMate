const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHash, createCipheriv, scryptSync } = require('node:crypto');
const { Pool } = require('pg');

const digest = value => createHash('sha256').update(value, 'utf8').digest('hex');
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(input) {
  let bits = 0, value = 0, output = '';
  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}
function encryptTotpSecret(secret, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join(':');
}
function passwordHash(password) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return 'scrypt$16384$8$1$' + salt.toString('hex') + '$' + derived.toString('hex');
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const keyHex = process.env.TOTP_ENCRYPTION_KEY || 'a'.repeat(64);
  if (!/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error('TOTP_ENCRYPTION_KEY must be 64 hex characters.');
  const key = Buffer.from(keyHex, 'hex');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  const userId = randomUUID();
  try {
    const email = 'customer-identity-mfa-' + randomUUID() + '@example.invalid';
    await pool.query(
      "INSERT INTO public.users (id, email, display_name, status, email_verified_at) VALUES ($1, $2, 'Customer MFA integration test', 'active', now())",
      [userId, email],
    );
    const originalHash = passwordHash('Customer MFA test password 1!');
    const changedHash = passwordHash('Customer MFA test password 2!');
    await pool.query('INSERT INTO public.user_credentials (user_id, password_hash) VALUES ($1, $2)', [userId, originalHash]);
    const secret = base32Encode(randomBytes(20));
    const encryptedSecret = encryptTotpSecret(secret, key);
    await pool.query(
      'INSERT INTO public.user_auth_security (user_id, totp_secret_encrypted, totp_enabled, totp_confirmed_at) VALUES ($1, $2, true, now())',
      [userId, encryptedSecret],
    );

    const changedChallengeHash = digest('changed-password-' + randomUUID());
    const issuedChanged = await pool.query(
      'SELECT challenge_expires_at FROM trademate_private.issue_customer_identity_totp_challenge($1, $2, $3)',
      [userId, originalHash, changedChallengeHash],
    );
    assert.equal(issuedChanged.rowCount, 1, 'verified password and enrolled TOTP must issue a customer MFA challenge');
    const challengeExpiry = new Date(issuedChanged.rows[0].challenge_expires_at).getTime();
    assert.ok(challengeExpiry > Date.now() && challengeExpiry <= Date.now() + 5 * 60 * 1000 + 5000, 'MFA challenge must expire within five minutes');

    const wrongPasswordChallengeHash = digest('wrong-password-' + randomUUID());
    const issuedWrongPassword = await pool.query(
      'SELECT challenge_expires_at FROM trademate_private.issue_customer_identity_totp_challenge($1, $2, $3)',
      [userId, changedHash, wrongPasswordChallengeHash],
    );
    assert.equal(issuedWrongPassword.rowCount, 0, 'wrong password snapshot must not issue an MFA challenge');

    await pool.query('UPDATE public.user_credentials SET password_hash = $2, updated_at = now() WHERE user_id = $1', [userId, changedHash]);
    const rejectedSessionHash = digest('session-rejected-after-password-change-' + randomUUID());
    const counter = Math.floor(Date.now() / 30000) + 1;
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const rejected = await pool.query(
      'SELECT verified_user_id FROM trademate_private.complete_customer_identity_totp_login($1, $2, $3, $4, $5, $6)',
      [changedChallengeHash, counter, rejectedSessionHash, expiresAt, '127.0.0.1', 'customer-identity-mfa-test'],
    );
    assert.equal(rejected.rowCount, 0, 'password change between factors must invalidate the MFA challenge');
    const rejectedSession = await pool.query('SELECT 1 FROM public.user_sessions WHERE token_hash = $1', [rejectedSessionHash]);
    assert.equal(rejectedSession.rowCount, 0, 'password-changed MFA challenge must not create a session');

    await pool.query('UPDATE public.user_credentials SET password_hash = $2, updated_at = now() WHERE user_id = $1', [userId, originalHash]);
    const validChallengeHash = digest('valid-mfa-challenge-' + randomUUID());
    const validIssue = await pool.query(
      'SELECT challenge_expires_at FROM trademate_private.issue_customer_identity_totp_challenge($1, $2, $3)',
      [userId, originalHash, validChallengeHash],
    );
    assert.equal(validIssue.rowCount, 1, 'unchanged password and enrolled TOTP must issue a fresh challenge');
    const validSessionHash = digest('valid-mfa-session-' + randomUUID());
    const completed = await pool.query(
      'SELECT verified_user_id FROM trademate_private.complete_customer_identity_totp_login($1, $2, $3, $4, $5, $6)',
      [validChallengeHash, counter, validSessionHash, expiresAt, '127.0.0.1', 'customer-identity-mfa-test'],
    );
    assert.equal(completed.rowCount, 1, 'valid customer MFA challenge must atomically create a session');
    assert.equal(String(completed.rows[0].verified_user_id), userId);
    const resolved = await pool.query(
      'SELECT subject, auth_time, expires_at FROM trademate_private.resolve_customer_identity_session($1)',
      [validSessionHash],
    );
    assert.equal(resolved.rowCount, 1, 'customer-owned session must be resolvable by its digest');
    assert.equal(String(resolved.rows[0].subject), userId);

    const replayChallengeHash = digest('replay-mfa-challenge-' + randomUUID());
    const replayIssue = await pool.query(
      'SELECT challenge_expires_at FROM trademate_private.issue_customer_identity_totp_challenge($1, $2, $3)',
      [userId, originalHash, replayChallengeHash],
    );
    assert.equal(replayIssue.rowCount, 1);
    const replaySessionHash = digest('replayed-mfa-session-' + randomUUID());
    const replayed = await pool.query(
      'SELECT verified_user_id FROM trademate_private.complete_customer_identity_totp_login($1, $2, $3, $4, $5, $6)',
      [replayChallengeHash, counter, replaySessionHash, expiresAt, '127.0.0.1', 'customer-identity-mfa-test'],
    );
    assert.equal(replayed.rowCount, 0, 'same TOTP counter must not create a second customer session');
    const replaySession = await pool.query('SELECT 1 FROM public.user_sessions WHERE token_hash = $1', [replaySessionHash]);
    assert.equal(replaySession.rowCount, 0);

    const consumedAgain = await pool.query(
      'SELECT verified_user_id FROM trademate_private.complete_customer_identity_totp_login($1, $2, $3, $4, $5, $6)',
      [validChallengeHash, counter + 1, digest('reused-challenge-session-' + randomUUID()), expiresAt, '127.0.0.1', 'customer-identity-mfa-test'],
    );
    assert.equal(consumedAgain.rowCount, 0, 'consumed MFA challenge must not be reused');

    await pool.query('UPDATE public.user_auth_security SET totp_enabled = false, totp_secret_encrypted = NULL, totp_confirmed_at = NULL WHERE user_id = $1', [userId]);
    const disabledChallenge = await pool.query(
      'SELECT challenge_expires_at FROM trademate_private.issue_customer_identity_totp_challenge($1, $2, $3)',
      [userId, originalHash, digest('disabled-mfa-' + randomUUID())],
    );
    assert.equal(disabledChallenge.rowCount, 0, 'disabled MFA must not create a second-factor challenge');

    // Simulate factor one succeeding while MFA is disabled, then MFA being enabled
    // before session issuance. The Identity-only issuer must fail closed.
    await pool.query('UPDATE public.user_auth_security SET totp_enabled = false, totp_secret_encrypted = NULL, totp_confirmed_at = NULL WHERE user_id = $1', [userId]);
    const raceVerifiedHash = changedHash;
    await pool.query('UPDATE public.user_credentials SET password_hash = $2, updated_at = now() WHERE user_id = $1', [userId, raceVerifiedHash]);
    await pool.query('UPDATE public.user_auth_security SET totp_secret_encrypted = $2, totp_enabled = true, totp_confirmed_at = now() WHERE user_id = $1', [userId, encryptedSecret]);
    const racedSessionHash = digest('password-only-after-mfa-enabled-' + randomUUID());
    const racedSession = await pool.query(
      'SELECT trademate_private.issue_customer_identity_password_login_session($1, $2, $3, $4, $5, $6) AS session_id',
      [userId, raceVerifiedHash, racedSessionHash, expiresAt, '127.0.0.1', 'customer-identity-mfa-test'],
    );
    assert.equal(racedSession.rows[0].session_id, null, 'password-only login must be rejected if MFA is enabled after factor one');
    const racedPersisted = await pool.query('SELECT 1 FROM public.user_sessions WHERE token_hash = $1', [racedSessionHash]);
    assert.equal(racedPersisted.rowCount, 0, 'MFA-enabled account must not receive a password-only session');

    // The same scoped issuer must allow password-only sessions when MFA is disabled.
    await pool.query('UPDATE public.user_auth_security SET totp_enabled = false, totp_secret_encrypted = NULL, totp_confirmed_at = NULL WHERE user_id = $1', [userId]);
    const normalSessionHash = digest('password-only-with-mfa-disabled-' + randomUUID());
    const normalSession = await pool.query(
      'SELECT trademate_private.issue_customer_identity_password_login_session($1, $2, $3, $4, $5, $6) AS session_id',
      [userId, raceVerifiedHash, normalSessionHash, expiresAt, '127.0.0.1', 'customer-identity-mfa-test'],
    );
    assert.ok(normalSession.rows[0].session_id, 'password-only session should be issued when MFA remains disabled');
    await pool.query('SELECT * FROM trademate_private.logout_presented_session($1)', [normalSessionHash]);

    // Accounts without a TOTP policy row are treated as MFA-disabled.
    await pool.query('DELETE FROM public.user_auth_security WHERE user_id = $1', [userId]);
    const noPolicySessionHash = digest('password-only-without-mfa-row-' + randomUUID());
    const noPolicySession = await pool.query(
      'SELECT trademate_private.issue_customer_identity_password_login_session($1, $2, $3, $4, $5, $6) AS session_id',
      [userId, raceVerifiedHash, noPolicySessionHash, expiresAt, '127.0.0.1', 'customer-identity-mfa-test'],
    );
    assert.ok(noPolicySession.rows[0].session_id, 'password-only session should work when the customer has no MFA policy row');
    await pool.query('SELECT * FROM trademate_private.logout_presented_session($1)', [noPolicySessionHash]);

    process.stdout.write('Customer Identity database MFA challenge, password snapshot, session, replay and one-time-use tests passed.\n');
  } finally {
    await pool.query('DELETE FROM public.users WHERE id = $1', [userId]).catch(() => undefined);
    key.fill(0);
    await pool.end();
  }
}

main().catch(error => {
  process.stderr.write('Customer Identity MFA integration test failed: ' + error.message + '\n');
  process.exitCode = 1;
});
